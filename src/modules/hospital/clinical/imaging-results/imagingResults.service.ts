import { prisma } from '../../../../db/prisma';
import { PacsService } from '../../radiology/pacs/pacs.service';
import { validateNoFoetalSexDisclosure } from '../../radiology/common/foetalSexGuard';

function httpError(status: number, code: string, message: string) {
  const err: any = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

export class ImagingResultsService {
  /**
   * Retrieves all released/signed/preliminary imaging results for an encounter.
   * Consumed by Doctor Portal, Nurse Station, and Patient App.
   */
  static async getEncounterImagingResults(
    hospitalId: string,
    encounterId: string,
    userId: string
  ) {
    const studies = await prisma.imagingStudy.findMany({
      where: {
        hospitalId,
        encounterId,
        status: { in: ['preliminary', 'reported', 'signed'] },
      },
      include: {
        reports: {
          where: { status: { in: ['preliminary', 'signed', 'amended'] } },
          orderBy: { version: 'desc' },
          include: {
            signedByUser: { select: { id: true, name: true } },
            author: { select: { id: true, name: true } },
          },
        },
        patient: {
          select: { id: true, patientNo: true, fullName: true, dob: true, gender: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const results = [];

    for (const study of studies) {
      const activeReport = study.reports[0] ?? null;
      let viewerInfo = null;

      try {
        viewerInfo = await PacsService.generateViewerLink(hospitalId, study.id, userId);
      } catch {
        // Fallback if viewer URL generation encounters issue
      }

      if (activeReport) {
        validateNoFoetalSexDisclosure(activeReport);
      }

      results.push({
        study_id: study.id,
        accession_no: study.accessionNo,
        procedure_code: study.procedureCode,
        procedure_name: study.procedureName,
        modality: study.modality,
        body_part: study.bodyPart,
        scheduled_start: study.scheduledStart,
        study_status: study.status,
        report: activeReport
          ? {
              id: activeReport.id,
              report_no: activeReport.reportNo,
              version: activeReport.version,
              status: activeReport.status,
              technique: activeReport.technique,
              comparison: activeReport.comparison,
              findings: activeReport.findings,
              impression: activeReport.impression,
              recommendations: activeReport.recommendations,
              measurements: activeReport.measurements,
              is_critical: activeReport.isCritical,
              signed_by: activeReport.signedByUser?.name ?? null,
              signed_at: activeReport.signedAt,
              addenda: activeReport.addenda,
              amend_reason: activeReport.amendReason,
            }
          : null,
        viewer: viewerInfo,
      });
    }

    return results;
  }

  /**
   * Retrieves single imaging study result.
   */
  static async getStudyImagingResult(
    hospitalId: string,
    studyId: string,
    userId: string
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
      include: {
        reports: {
          where: { status: { in: ['preliminary', 'signed', 'amended'] } },
          orderBy: { version: 'desc' },
          include: {
            signedByUser: { select: { id: true, name: true } },
            author: { select: { id: true, name: true } },
          },
        },
        patient: {
          select: { id: true, patientNo: true, fullName: true, dob: true, gender: true },
        },
      },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    const activeReport = study.reports[0] ?? null;
    let viewerInfo = null;

    try {
      viewerInfo = await PacsService.generateViewerLink(hospitalId, study.id, userId);
    } catch {
      // Ignored
    }

    if (activeReport) {
      validateNoFoetalSexDisclosure(activeReport);
    }

    return {
      study_id: study.id,
      accession_no: study.accessionNo,
      procedure_code: study.procedureCode,
      procedure_name: study.procedureName,
      modality: study.modality,
      body_part: study.bodyPart,
      scheduled_start: study.scheduledStart,
      study_status: study.status,
      report: activeReport
        ? {
            id: activeReport.id,
            report_no: activeReport.reportNo,
            version: activeReport.version,
            status: activeReport.status,
            technique: activeReport.technique,
            comparison: activeReport.comparison,
            findings: activeReport.findings,
            impression: activeReport.impression,
            recommendations: activeReport.recommendations,
            measurements: activeReport.measurements,
            is_critical: activeReport.isCritical,
            signed_by: activeReport.signedByUser?.name ?? null,
            signed_at: activeReport.signedAt,
            addenda: activeReport.addenda,
            amend_reason: activeReport.amendReason,
          }
        : null,
      viewer: viewerInfo,
    };
  }

  /**
   * Patient imaging history across encounters.
   */
  static async getPatientImagingHistory(
    hospitalId: string,
    patientId: string
  ) {
    const studies = await prisma.imagingStudy.findMany({
      where: {
        hospitalId,
        patientId,
        status: { in: ['reported', 'signed'] },
      },
      include: {
        reports: {
          where: { status: 'signed' },
          orderBy: { version: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return studies.map((s) => {
      const rep = s.reports[0] ?? null;
      if (rep) {
        validateNoFoetalSexDisclosure(rep);
      }
      return {
        study_id: s.id,
        accession_no: s.accessionNo,
        procedure_name: s.procedureName,
        modality: s.modality,
        body_part: s.bodyPart,
        reported_at: rep?.signedAt ?? s.updatedAt,
        impression: rep?.impression ?? null,
        is_critical: rep?.isCritical ?? false,
      };
    });
  }
}
