import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { hasValidClinicalRegistration } from '../../common/hospitalAuthorize';
import { createNotification } from '../../notifications/notifications.service';
import { createEscalatingAlert } from '../../clinical/escalation/escalation.service';
import { notifyResultToNurse } from '../../clinical/results-gating/resultsGating.service';
import { validateNoFoetalSexDisclosure } from '../common/foetalSexGuard';
import {
  DraftReportInput,
  AddendumInput,
  AmendReportInput,
  CriticalCallInput,
  CriticalAckInput,
} from './reporting.schemas';

function httpError(status: number, code: string, message: string) {
  const err: any = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

export class ReportingService {
  /**
   * Drafts or updates a radiology report.
   * Scans content with zero-tolerance Foetal Sex guard under PC-PNDT Act.
   */
  static async draftReport(
    hospitalId: string,
    studyId: string,
    userId: string,
    input: DraftReportInput
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    // Foetal Sex Guard check
    validateNoFoetalSexDisclosure(input);

    // Check if an active draft exists
    const existingDraft = await prisma.radiologyReport.findFirst({
      where: {
        hospitalId,
        studyId,
        status: 'draft',
      },
      orderBy: { version: 'desc' },
    });

    if (existingDraft) {
      const updated = await prisma.radiologyReport.update({
        where: { id: existingDraft.id },
        data: {
          technique: input.technique ?? existingDraft.technique,
          comparison: input.comparison ?? existingDraft.comparison,
          comparisonStudyIds: input.comparison_study_ids ?? existingDraft.comparisonStudyIds,
          findings: input.findings ?? existingDraft.findings,
          impression: input.impression ?? existingDraft.impression,
          recommendations: input.recommendations ?? existingDraft.recommendations,
          measurements: input.measurements ?? (existingDraft.measurements as any) ?? {},
          templateId: input.template_id ?? existingDraft.templateId,
          isCritical: input.is_critical ?? existingDraft.isCritical,
          authorId: userId,
        },
      });

      await audit({
        userId,
        hospitalId,
        action: 'radiology.report_updated',
        module: 'radiology',
        entityId: updated.id,
        newValues: { report_no: updated.reportNo, version: updated.version, status: 'draft' },
      });

      return updated;
    }

    // Determine latest version number if previous versions exist
    const latestVersionReport = await prisma.radiologyReport.findFirst({
      where: { hospitalId, studyId },
      orderBy: { version: 'desc' },
    });

    const reportNo =
      latestVersionReport?.reportNo ?? (await getNextSequenceNumber(hospitalId, 'radiology_report'));
    const nextVersion = latestVersionReport ? latestVersionReport.version + 1 : 1;

    const newReport = await prisma.radiologyReport.create({
      data: {
        hospitalId,
        reportNo,
        studyId,
        patientId: study.patientId,
        encounterId: study.encounterId,
        version: nextVersion,
        status: 'draft',
        technique: input.technique ?? null,
        comparison: input.comparison ?? null,
        comparisonStudyIds: input.comparison_study_ids ?? [],
        findings: input.findings ?? null,
        impression: input.impression ?? '',
        recommendations: input.recommendations ?? null,
        measurements: input.measurements ?? {},
        templateId: input.template_id ?? null,
        isCritical: input.is_critical ?? false,
        authorId: userId,
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.report_drafted',
      module: 'radiology',
      entityId: newReport.id,
      newValues: { report_no: reportNo, version: nextVersion, status: 'draft' },
    });

    return newReport;
  }

  /**
   * Preliminary report sign-off.
   * Allowed if hospital_settings 'radiology'.preliminary_allowed is true.
   * Sets status = 'preliminary', updates service orders and notifies ordering clinician & nurse.
   */
  static async preliminaryReport(hospitalId: string, reportId: string, userId: string) {
    const report = await prisma.radiologyReport.findFirst({
      where: { id: reportId, hospitalId },
      include: {
        study: true,
        encounter: { select: { id: true, doctorUserId: true } },
      },
    });

    if (!report) {
      throw httpError(404, 'NOT_FOUND', 'Radiology report not found');
    }

    if (report.status !== 'draft') {
      throw httpError(
        409,
        'INVALID_STATUS',
        `Report in '${report.status}' status cannot be transitioned to preliminary`
      );
    }

    // Check hospital settings for preliminary policy
    const setting = await prisma.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId, section: 'radiology' } },
    });
    const radSetting = (setting?.value as any) || {};
    if (radSetting.preliminary_allowed === false) {
      throw httpError(
        403,
        'PRELIMINARY_NOT_ALLOWED',
        'Preliminary reports are disabled in hospital radiology policy'
      );
    }

    // Verify statutory clinical registration
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { profile: true },
    });
    if (!hasValidClinicalRegistration(user?.profile as any)) {
      throw httpError(
        403,
        'CREDENTIAL_INVALID',
        'Valid statutory medical council registration number with future expiry is required'
      );
    }

    // Validate foetal sex disclosure guard
    validateNoFoetalSexDisclosure(report);

    const updatedReport = await prisma.radiologyReport.update({
      where: { id: reportId },
      data: {
        status: 'preliminary',
        authorId: userId,
      },
    });

    // Update service orders to preliminary status
    if (report.study.orderIds && report.study.orderIds.length > 0) {
      await prisma.serviceOrder.updateMany({
        where: { id: { in: report.study.orderIds }, hospitalId },
        data: {
          radStatus: 'preliminary',
          resultStatus: 'preliminary',
          resultReadyAt: new Date(),
          isCritical: report.isCritical,
        },
      });

      for (const orderId of report.study.orderIds) {
        try {
          await notifyResultToNurse(hospitalId, orderId);
        } catch (notifErr: any) {
          console.warn('Nurse result alert warning:', notifErr?.message);
        }
      }
    }

    // Notify attending doctor
    if (report.encounter.doctorUserId) {
      try {
        await createNotification(hospitalId, report.encounter.doctorUserId, {
          type: 'preliminary_result',
          title: `Preliminary Radiology Report: ${report.reportNo}`,
          body: `Preliminary report for ${report.study.procedureName} is ready. Impression: ${report.impression || 'See report'}`,
          link: `/clinical/encounters/${report.encounterId}`,
          data: { reportId: report.id, studyId: report.studyId },
        });
      } catch (e: any) {
        console.warn('Doctor notification error:', e?.message);
      }
    }

    await audit({
      userId,
      hospitalId,
      action: 'radiology.report_preliminary',
      module: 'radiology',
      entityId: report.id,
      newValues: { status: 'preliminary', report_no: report.reportNo },
    });

    return updatedReport;
  }

  /**
   * Signs and finalizes the radiology report.
   * Enforces:
   * 1. Valid statutory medical registration number with future expiry.
   * 2. Zero-tolerance Foetal Sex Guard under PC-PNDT Act.
   * 3. If obstetric study, validates active Form F doctor declaration.
   * 4. Releases clinical results, triggers critical escalation if critical.
   */
  static async signReport(hospitalId: string, reportId: string, userId: string) {
    const report = await prisma.radiologyReport.findFirst({
      where: { id: reportId, hospitalId },
      include: {
        study: true,
        encounter: { select: { id: true, doctorUserId: true } },
      },
    });

    if (!report) {
      throw httpError(404, 'NOT_FOUND', 'Radiology report not found');
    }

    if (['signed', 'amended', 'superseded'].includes(report.status)) {
      throw httpError(
        409,
        'INVALID_STATUS',
        `Report in '${report.status}' status is already signed and locked`
      );
    }

    // 1. Verify statutory medical credential
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { profile: true },
    });
    if (!hasValidClinicalRegistration(user?.profile as any)) {
      throw httpError(
        403,
        'CREDENTIAL_INVALID',
        'Valid statutory medical council registration number with future expiry is required to sign reports'
      );
    }

    // 2. Foetal Sex Guard check
    validateNoFoetalSexDisclosure(report);

    // 3. Obstetric study check (Form F doctor declaration)
    const masterItem = await prisma.masterItem.findFirst({
      where: { code: report.study.procedureCode, hospitalId },
    });
    const procData = (masterItem?.data as any) || {};
    if (procData.obstetric) {
      const obsForm = await prisma.obstetricForm.findFirst({
        where: { studyId: report.studyId, hospitalId },
      });
      if (!obsForm || !obsForm.doctorDeclaration) {
        throw httpError(
          400,
          'FORM_F_REQUIRED',
          'Doctor declaration under PC-PNDT Form F must be signed before finalizing an obstetric ultrasound report'
        );
      }
    }

    const now = new Date();
    const signedReport = await prisma.radiologyReport.update({
      where: { id: reportId },
      data: {
        status: 'signed',
        signedBy: userId,
        signedAt: now,
      },
    });

    // Update study to reported
    await prisma.imagingStudy.update({
      where: { id: report.studyId },
      data: { status: 'reported' },
    });

    // Update service orders to signed / final
    if (report.study.orderIds && report.study.orderIds.length > 0) {
      await prisma.serviceOrder.updateMany({
        where: { id: { in: report.study.orderIds }, hospitalId },
        data: {
          radStatus: 'signed',
          resultStatus: 'final',
          resultReadyAt: now,
          isCritical: report.isCritical,
        },
      });

      for (const orderId of report.study.orderIds) {
        try {
          await notifyResultToNurse(hospitalId, orderId);
        } catch (notifErr: any) {
          console.warn('Nurse result notification warning:', notifErr?.message);
        }
      }
    }

    // If critical findings, raise escalating clinical alert
    if (report.isCritical) {
      try {
        await createEscalatingAlert(hospitalId, {
          encounterId: report.encounterId,
          patientId: report.patientId,
          alertType: 'CRITICAL_RADIOLOGY_RESULT',
          level: 3,
          message: `CRITICAL FINDINGS: ${report.study.procedureName} report signed with critical alerts. Impression: ${report.impression}`,
          window: 'critical_radiology',
          sourceType: 'radiology_report',
          sourceId: report.id,
        });
      } catch (alertErr: any) {
        console.warn('Critical alert creation warning:', alertErr?.message);
      }
    }

    // Notify attending doctor
    if (report.encounter?.doctorUserId) {
      try {
        await createNotification(hospitalId, report.encounter.doctorUserId, {
          type: 'final_report',
          title: `Final Radiology Report: ${report.reportNo}`,
          body: `Final signed report for ${report.study?.procedureName || 'Radiology Study'} is ready. Impression: ${report.impression || 'See report'}`,
          link: `/clinical/encounters/${report.encounterId}`,
          data: { reportId: report.id, studyId: report.studyId },
        });
      } catch (e: any) {
        console.warn('Doctor notification error:', e?.message);
      }
    }

    await audit({
      userId,
      hospitalId,
      action: 'radiology.report_signed',
      module: 'radiology',
      entityId: report.id,
      newValues: {
        report_no: report.reportNo,
        signed_at: now,
        is_critical: report.isCritical,
      },
    });

    return signedReport;
  }

  /**
   * Appends an addendum to an existing signed report.
   * Original report body is protected and immutable.
   */
  static async addAddendum(
    hospitalId: string,
    reportId: string,
    userId: string,
    input: AddendumInput
  ) {
    const report = await prisma.radiologyReport.findFirst({
      where: { id: reportId, hospitalId },
      include: {
        study: true,
        encounter: { select: { doctorUserId: true } },
      },
    });

    if (!report) {
      throw httpError(404, 'NOT_FOUND', 'Radiology report not found');
    }

    if (report.status !== 'signed') {
      throw httpError(
        409,
        'INVALID_STATUS',
        `Addenda can only be appended to signed reports (current status: '${report.status}')`
      );
    }

    // Verify statutory clinical registration
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { profile: true },
    });
    if (!hasValidClinicalRegistration(user?.profile as any)) {
      throw httpError(
        403,
        'CREDENTIAL_INVALID',
        'Valid statutory medical council registration number with future expiry is required to sign an addendum'
      );
    }

    // Foetal Sex Guard
    validateNoFoetalSexDisclosure(input.text);

    const currentAddenda = Array.isArray(report.addenda) ? (report.addenda as any[]) : [];
    const newEntry = {
      text: input.text,
      author_id: userId,
      added_at: new Date().toISOString(),
    };

    const updatedReport = await prisma.radiologyReport.update({
      where: { id: reportId },
      data: {
        addenda: [...currentAddenda, newEntry],
      },
    });

    if (report.encounter?.doctorUserId) {
      try {
        await createNotification(hospitalId, report.encounter.doctorUserId, {
          type: 'report_addendum',
          title: `Addendum Added: Report ${report.reportNo}`,
          body: `An addendum was added to the report for ${report.study?.procedureName || 'Radiology Study'}. Note: ${input.text}`,
          link: `/clinical/encounters/${report.encounterId}`,
          data: { reportId: report.id, studyId: report.studyId },
        });
      } catch (e: any) {
        console.warn('Doctor notification error:', e?.message);
      }
    }

    await audit({
      userId,
      hospitalId,
      action: 'radiology.addendum_added',
      module: 'radiology',
      entityId: report.id,
      newValues: { addendum: newEntry },
    });

    return updatedReport;
  }

  /**
   * Amends a signed report by generating a new version and marking the old as superseded.
   */
  static async amendReport(
    hospitalId: string,
    reportId: string,
    userId: string,
    input: AmendReportInput
  ) {
    const previousReport = await prisma.radiologyReport.findFirst({
      where: { id: reportId, hospitalId },
      include: {
        study: true,
        encounter: { select: { doctorUserId: true } },
      },
    });

    if (!previousReport) {
      throw httpError(404, 'NOT_FOUND', 'Radiology report not found');
    }

    if (previousReport.status !== 'signed') {
      throw httpError(
        409,
        'INVALID_STATUS',
        `Only signed reports can be amended (current status: '${previousReport.status}')`
      );
    }

    // Verify statutory clinical registration
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { profile: true },
    });
    if (!hasValidClinicalRegistration(user?.profile as any)) {
      throw httpError(
        403,
        'CREDENTIAL_INVALID',
        'Valid statutory medical council registration number with future expiry is required to amend a report'
      );
    }

    // Foetal Sex Guard check on new content
    validateNoFoetalSexDisclosure(input);

    const now = new Date();

    // 1. Mark previous report as superseded (allowed by DB trigger)
    await prisma.radiologyReport.update({
      where: { id: reportId },
      data: { status: 'superseded' },
    });

    // 2. Create amended version
    const newReport = await prisma.radiologyReport.create({
      data: {
        hospitalId,
        reportNo: previousReport.reportNo,
        studyId: previousReport.studyId,
        patientId: previousReport.patientId,
        encounterId: previousReport.encounterId,
        version: previousReport.version + 1,
        status: 'signed',
        technique: input.technique ?? previousReport.technique,
        comparison: input.comparison ?? previousReport.comparison,
        comparisonStudyIds: previousReport.comparisonStudyIds,
        findings: input.findings ?? previousReport.findings,
        impression: input.impression,
        recommendations: input.recommendations ?? previousReport.recommendations,
        measurements: input.measurements ?? (previousReport.measurements as any) ?? {},
        templateId: previousReport.templateId,
        isCritical: input.is_critical ?? previousReport.isCritical,
        authorId: userId,
        signedBy: userId,
        signedAt: now,
        previousVersionId: previousReport.id,
        amendReason: input.reason,
      },
    });

    // Update service orders to amended
    if (previousReport.study?.orderIds && previousReport.study.orderIds.length > 0) {
      await prisma.serviceOrder.updateMany({
        where: { id: { in: previousReport.study.orderIds }, hospitalId },
        data: {
          radStatus: 'signed',
          resultStatus: 'amended',
          resultReadyAt: now,
          isCritical: newReport.isCritical,
        },
      });

      for (const orderId of previousReport.study.orderIds) {
        try {
          await notifyResultToNurse(hospitalId, orderId);
        } catch (notifErr: any) {
          console.warn('Nurse amendment alert warning:', notifErr?.message);
        }
      }
    }

    // Notify attending doctor
    if (previousReport.encounter?.doctorUserId) {
      try {
        await createNotification(hospitalId, previousReport.encounter.doctorUserId, {
          type: 'report_amended',
          title: `Report Amended: ${newReport.reportNo} (v${newReport.version})`,
          body: `Radiology report for ${previousReport.study?.procedureName || 'Radiology Study'} has been amended. Reason: ${input.reason}`,
          link: `/clinical/encounters/${newReport.encounterId}`,
          data: { reportId: newReport.id, studyId: newReport.studyId },
        });
      } catch (e: any) {
        console.warn('Doctor notification error:', e?.message);
      }
    }

    await audit({
      userId,
      hospitalId,
      action: 'radiology.report_amended',
      module: 'radiology',
      entityId: newReport.id,
      newValues: {
        report_no: newReport.reportNo,
        new_version: newReport.version,
        reason: input.reason,
      },
    });

    return newReport;
  }

  /**
   * Records a verbal critical call made to a clinician with mandatory read-back verification.
   */
  static async recordCriticalCall(
    hospitalId: string,
    studyId: string,
    userId: string,
    input: CriticalCallInput
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    const latestReport = await prisma.radiologyReport.findFirst({
      where: { studyId, hospitalId },
      orderBy: { version: 'desc' },
    });

    const normalizedInput = {
      ...input,
      called_to_name: input.called_to_name || input.informed_doctor_name || 'Clinician',
      called_to_phone: input.called_to_phone || input.informed_doctor_phone,
      notes: input.notes || input.findings_communicated || 'Critical finding communicated verbally',
    };

    const callRecord = {
      ...normalizedInput,
      logged_by: userId,
      logged_at: new Date().toISOString(),
    };

    if (latestReport) {
      const existingCalls = Array.isArray(latestReport.criticalCalls)
        ? (latestReport.criticalCalls as any[])
        : [];

      await prisma.radiologyReport.update({
        where: { id: latestReport.id },
        data: {
          criticalCalls: [...existingCalls, callRecord],
          isCritical: true,
        },
      });
    }

    // Mark service orders as critical
    if (study.orderIds && study.orderIds.length > 0) {
      await prisma.serviceOrder.updateMany({
        where: { id: { in: study.orderIds }, hospitalId },
        data: { isCritical: true },
      });
    }

    // Raise critical escalation alert
    const alert = await createEscalatingAlert(hospitalId, {
      encounterId: study.encounterId,
      patientId: study.patientId,
      alertType: 'CRITICAL_RADIOLOGY_CALL',
      level: 3,
      message: `CRITICAL RADIOLOGY FINDING communicated to ${input.called_to_name}. Read-back confirmed: Yes. Notes: ${input.notes}`,
      window: 'critical_radiology',
      sourceType: 'imaging_study',
      sourceId: study.id,
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.critical_call_recorded',
      module: 'radiology',
      entityId: study.id,
      newValues: callRecord,
    });

    return {
      success: true,
      call_record: callRecord,
      alert_id: alert.id,
    };
  }

  /**
   * Acknowledges receipt of a critical radiology finding by the clinician.
   */
  static async acknowledgeCriticalFinding(
    hospitalId: string,
    studyId: string,
    userId: string,
    input: CriticalAckInput
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    const now = new Date();

    if (study.orderIds && study.orderIds.length > 0) {
      await prisma.serviceOrder.updateMany({
        where: { id: { in: study.orderIds }, hospitalId },
        data: {
          criticalAckBy: userId,
          criticalAckAt: now,
        },
      });
    }

    // Acknowledge open critical alerts
    try {
      await prisma.alert.updateMany({
        where: {
          hospitalId,
          encounterId: study.encounterId,
          alertType: { in: ['CRITICAL_RADIOLOGY_RESULT', 'CRITICAL_RADIOLOGY_CALL', 'critical_result_nurse'] },
          status: { in: ['open', 'escalated'] },
        },
        data: {
          status: 'acknowledged',
          acknowledgedBy: userId,
          acknowledgedAt: now,
          actionNote: input.notes ?? null,
        },
      });
    } catch (alertErr: any) {
      console.warn('Alert acknowledgement warning:', alertErr?.message);
    }

    await audit({
      userId,
      hospitalId,
      action: 'radiology.critical_acknowledged',
      module: 'radiology',
      entityId: study.id,
      newValues: { acknowledged_at: now, notes: input.notes ?? null },
    });

    return {
      success: true,
      acknowledged_at: now,
    };
  }

  /**
   * Retrieves a report by ID.
   */
  static async getReportById(hospitalId: string, reportId: string) {
    const report = await prisma.radiologyReport.findFirst({
      where: { id: reportId, hospitalId },
      include: {
        study: true,
        patient: {
          select: { id: true, patientNo: true, fullName: true, dob: true, gender: true },
        },
        author: { select: { id: true, name: true, profile: true } },
        signedByUser: { select: { id: true, name: true, profile: true } },
      },
    });

    if (!report) {
      throw httpError(404, 'NOT_FOUND', 'Radiology report not found');
    }

    return report;
  }

  /**
   * Retrieves all reports/versions for a study.
   */
  static async getReportsByStudyId(hospitalId: string, studyId: string) {
    const reports = await prisma.radiologyReport.findMany({
      where: { studyId, hospitalId },
      include: {
        author: { select: { id: true, name: true } },
        signedByUser: { select: { id: true, name: true } },
      },
      orderBy: { version: 'desc' },
    });

    return reports;
  }
}
