import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { validateNoFoetalSexDisclosure } from '../common/foetalSexGuard';
import { createEscalatingAlert } from '../../clinical/escalation/escalation.service';
import { createNotification } from '../../notifications/notifications.service';
import {
  RegisterReadingPartnerInput,
  DispatchStudyInput,
  ReceivePartnerReportInput,
} from './teleradiology.schemas';

function httpError(status: number, code: string, message: string) {
  const err: any = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

export class TeleradiologyService {
  /**
   * Lists registered active reading partners for the hospital.
   */
  static async listPartners(hospitalId: string) {
    return prisma.party.findMany({
      where: {
        hospitalId,
        partyType: 'reading_partner',
        status: 'active',
      },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Retrieves a specific reading partner.
   */
  static async getPartner(hospitalId: string, partnerId: string) {
    const partner = await prisma.party.findFirst({
      where: {
        id: partnerId,
        hospitalId,
        partyType: 'reading_partner',
      },
    });

    if (!partner) {
      throw httpError(404, 'PARTNER_NOT_FOUND', 'Reading partner not found');
    }

    return partner;
  }

  /**
   * Registers a new reading partner (party_type = 'reading_partner').
   */
  static async registerPartner(
    hospitalId: string,
    userId: string,
    input: RegisterReadingPartnerInput
  ) {
    const existing = await prisma.party.findFirst({
      where: {
        hospitalId,
        partyType: 'reading_partner',
        code: input.code,
      },
    });

    if (existing) {
      throw httpError(409, 'PARTNER_EXISTS', `Reading partner with code ${input.code} already exists`);
    }

    const partner = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'reading_partner',
        code: input.code,
        name: input.name,
        gstin: input.gstin ?? null,
        contact: input.contact as any,
        attributes: input.attributes as any,
        status: 'active',
        createdBy: userId,
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.teleradiology.partner_registered',
      module: 'radiology',
      entityId: partner.id,
      newValues: { code: input.code, name: input.name },
    });

    return partner;
  }

  /**
   * Dispatches an imaging study to an outsourced reading partner.
   */
  static async dispatchStudy(
    hospitalId: string,
    userId: string,
    studyId: string,
    input: DispatchStudyInput
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    if (['to_schedule', 'scheduled', 'signed', 'cancelled'].includes(study.status)) {
      throw httpError(
        400,
        'INVALID_STUDY_STATUS_FOR_DISPATCH',
        `Cannot dispatch study in '${study.status}' status. Scans must be completed before teleradiology dispatch.`
      );
    }

    const partner = await prisma.party.findFirst({
      where: {
        id: input.partner_party_id,
        hospitalId,
        partyType: 'reading_partner',
        status: 'active',
      },
    });

    if (!partner) {
      throw httpError(404, 'PARTNER_NOT_FOUND', 'Active reading partner not found');
    }

    const teleradData = {
      partner_party_id: partner.id,
      partner_name: partner.name,
      sent_at: new Date().toISOString(),
      tat_committed_hours: input.tat_committed_hours,
      fee: input.fee ?? null,
      status: 'dispatched',
      dispatched_by: userId,
      notes: input.notes ?? null,
    };

    const updated = await prisma.imagingStudy.update({
      where: { id: study.id },
      data: {
        teleradiology: teleradData as any,
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.teleradiology.dispatched',
      module: 'radiology',
      entityId: study.id,
      newValues: {
        accession_no: study.accessionNo,
        partner_party_id: partner.id,
        partner_name: partner.name,
        tat_committed_hours: input.tat_committed_hours,
      },
    });

    return {
      success: true,
      study_id: study.id,
      accession_no: study.accessionNo,
      teleradiology: teleradData,
    };
  }

  /**
   * Receives and processes an outsourced reading report from a reading partner.
   * Enforces PC-PNDT foetal sex prevention, and respects hospital co-sign policy.
   */
  static async receivePartnerReport(
    hospitalId: string,
    userId: string,
    studyId: string,
    input: ReceivePartnerReportInput
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
      include: {
        reports: { orderBy: { version: 'desc' }, take: 1 },
      },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    // Zero-tolerance PC-PNDT foetal sex check
    validateNoFoetalSexDisclosure([
      input.findings,
      input.impression,
      input.recommendations || '',
      input.technique || '',
    ]);

    // Check hospital teleradiology co-sign policy
    const settingsRecord = await prisma.hospitalSetting.findFirst({
      where: { hospitalId, section: 'radiology' },
    });
    const settings = (settingsRecord?.value as any) || {};
    // Safe clinical default: requires in-house co-sign unless explicitly configured false
    const cosignRequired = settings.teleradiology_cosign_required !== false;

    const reportNo = await getNextSequenceNumber(hospitalId, 'radiology_report');

    let reportStatus = cosignRequired ? 'draft' : 'signed';
    let studyStatusUpdate = cosignRequired ? study.status : 'signed';

    const existingTelerad = (study.teleradiology as any) || {};
    const updatedTelerad = {
      ...existingTelerad,
      partner_radiologist_name: input.partner_radiologist_name,
      partner_registration_no: input.partner_registration_no,
      received_at: new Date().toISOString(),
      status: cosignRequired ? 'received_pending_cosign' : 'accepted',
      requires_cosign: cosignRequired,
      fee_recorded: existingTelerad.fee ?? null,
    };

    const partnerAuthorPayload = {
      teleradiology: true,
      partner_party_id: existingTelerad.partner_party_id ?? null,
      partner_name: existingTelerad.partner_name ?? 'Outsourced Partner',
      partner_radiologist_name: input.partner_radiologist_name,
      partner_registration_no: input.partner_registration_no,
      partner_registration_expiry: input.registration_expiry ?? null,
      requires_cosign: cosignRequired,
      report_file: input.report_file ?? null,
    };

    // Create report record
    const report = await prisma.radiologyReport.create({
      data: {
        hospitalId,
        studyId: study.id,
        patientId: study.patientId,
        encounterId: study.encounterId,
        reportNo,
        version: 1,
        technique: input.technique ?? null,
        findings: input.findings,
        impression: input.impression,
        recommendations: input.recommendations ?? null,
        isCritical: input.is_critical,
        status: reportStatus,
        partnerAuthor: partnerAuthorPayload as any,
        authorId: userId,
        signedBy: cosignRequired ? null : userId,
        signedAt: cosignRequired ? null : new Date(),
      },
    });

    // Update study state
    await prisma.imagingStudy.update({
      where: { id: study.id },
      data: {
        status: studyStatusUpdate,
        teleradiology: updatedTelerad as any,
      },
    });

    // Update related service orders
    if (study.orderIds && study.orderIds.length > 0) {
      if (!cosignRequired) {
        await prisma.serviceOrder.updateMany({
          where: { id: { in: study.orderIds }, hospitalId },
          data: {
            radStatus: 'signed',
            resultStatus: 'final',
            isCritical: input.is_critical,
            reviewedBy: userId,
            reviewedAt: new Date(),
          },
        });
      } else {
        await prisma.serviceOrder.updateMany({
          where: { id: { in: study.orderIds }, hospitalId },
          data: {
            radStatus: 'preliminary',
            resultStatus: 'preliminary',
            isCritical: input.is_critical,
          },
        });
      }
    }

    // Critical finding escalating alert (always triggered immediately for patient safety)
    if (input.is_critical) {
      try {
        await createEscalatingAlert(hospitalId, {
          encounterId: study.encounterId,
          alertType: 'CRITICAL_IMAGING_FINDING',
          level: 3,
          message: `CRITICAL TELERADIOLOGY FINDING: Study ${study.accessionNo} (${study.procedureName}). Findings: ${input.critical_findings.join(', ') || input.impression}`,
          window: 'critical_radiology',
          sourceType: 'radiology_report',
          sourceId: report.id,
        });
      } catch (alertErr: any) {
        console.warn('Escalating alert warning for teleradiology critical finding:', alertErr?.message);
      }
    }

    if (cosignRequired) {
      // Notify in-house radiologist team about pending co-signature
      try {
        const inCharge = await prisma.user.findFirst({
          where: { hospitalId, role: 'doctor', subRole: 'radiologist' },
          select: { id: true },
        });
        if (inCharge) {
          await createNotification(hospitalId, inCharge.id, {
            type: 'teleradiology_cosign_required',
            title: 'Teleradiology Co-Sign Required',
            body: `Outsourced read received for ${study.accessionNo} (${study.procedureName}). Please review and co-sign.`,
            link: `/radiology/reporting?studyId=${study.id}`,
            data: { studyId: study.id, reportId: report.id },
          });
        }
      } catch (notifErr: any) {
        console.warn('Notification warning for teleradiology co-sign:', notifErr?.message);
      }
    }

    await audit({
      userId,
      hospitalId,
      action: 'radiology.teleradiology.received',
      module: 'radiology',
      entityId: report.id,
      newValues: {
        study_id: study.id,
        accession_no: study.accessionNo,
        report_no: reportNo,
        cosign_required: cosignRequired,
        partner_radiologist: input.partner_radiologist_name,
        is_critical: input.is_critical,
      },
    });

    return {
      report,
      cosign_required: cosignRequired,
      teleradiology: updatedTelerad,
    };
  }
}
