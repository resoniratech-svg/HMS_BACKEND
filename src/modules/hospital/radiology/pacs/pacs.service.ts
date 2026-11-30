import crypto from 'crypto';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { verifyPassword } from '../../../../utils/crypto';
import { PacsStudyReceivedInput, PacsWorklistQuery } from './pacs.schemas';

function httpError(status: number, code: string, message: string) {
  const err: any = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

export class PacsService {
  /**
   * Authenticates PACS requests by key and optional IP allow-list.
   * Key is checked against hashed key in hospital_settings 'pacs'.
   */
  static async authenticatePacs(
    rawKey: string,
    hospitalIdHint?: string,
    clientIp?: string
  ): Promise<string> {
    if (!rawKey) {
      throw httpError(401, 'UNAUTHORIZED', 'PACS interface key is required');
    }

    const whereClause: any = { section: 'pacs' };
    if (hospitalIdHint) {
      whereClause.hospitalId = hospitalIdHint;
    }

    const settings = await prisma.hospitalSetting.findMany({
      where: whereClause,
      select: { hospitalId: true, value: true },
    });

    for (const setting of settings) {
      const val = (setting.value as any) || {};
      if (val.enabled === false) continue;

      const storedHash = val.key_hash || val.pacs_key_hash || val.hashed_key || val.key;
      if (!storedHash) continue;

      let match = false;
      if (storedHash.startsWith('$2b$') || storedHash.startsWith('$2a$')) {
        match = await verifyPassword(rawKey, storedHash);
      } else {
        const sha256 = crypto.createHash('sha256').update(rawKey).digest('hex');
        match = storedHash === sha256 || storedHash === rawKey;
      }

      if (match) {
        // Check IP allowlist if configured
        if (Array.isArray(val.ip_allowlist) && val.ip_allowlist.length > 0 && clientIp) {
          const allowed = val.ip_allowlist.includes(clientIp) || val.ip_allowlist.includes('0.0.0.0/0');
          if (!allowed) {
            throw httpError(403, 'IP_FORBIDDEN', `Client IP ${clientIp} is not authorized for PACS interface`);
          }
        }
        return setting.hospitalId;
      }
    }

    throw httpError(401, 'UNAUTHORIZED', 'Invalid PACS interface key');
  }

  /**
   * Modality worklist feed for PACS / MWL broker (keyed by accession).
   */
  static async getModalityWorklist(hospitalId: string, query: PacsWorklistQuery) {
    const where: any = {
      hospitalId,
      status: { in: ['scheduled', 'checked_in', 'in_progress'] },
    };

    if (query.machine) {
      where.machineCode = query.machine;
    }
    if (query.modality) {
      where.modality = { equals: query.modality, mode: 'insensitive' };
    }
    if (query.date) {
      const startOfDay = new Date(`${query.date}T00:00:00.000Z`);
      const endOfDay = new Date(`${query.date}T23:59:59.999Z`);
      where.scheduledStart = { gte: startOfDay, lte: endOfDay };
    }

    const studies = await prisma.imagingStudy.findMany({
      where,
      include: {
        patient: {
          select: {
            id: true,
            patientNo: true,
            fullName: true,
            dob: true,
            gender: true,
          },
        },
      },
      orderBy: { scheduledStart: 'asc' },
    });

    const worklist = studies.map((s) => ({
      accession_no: s.accessionNo,
      study_id: s.id,
      patient_id: s.patient.patientNo,
      patient_name: s.patient.fullName,
      patient_dob: s.patient.dob ? s.patient.dob.toISOString().split('T')[0] : null,
      patient_gender: s.patient.gender,
      modality: s.modality,
      procedure_code: s.procedureCode,
      procedure_name: s.procedureName,
      body_part: s.bodyPart,
      side: s.side,
      machine_code: s.machineCode,
      scheduled_start: s.scheduledStart?.toISOString() ?? null,
      status: s.status,
    }));

    await audit({
      hospitalId,
      action: 'pacs.worklist_queried',
      module: 'radiology',
      userRole: 'pacs',
      newValues: { count: worklist.length, query },
    });

    return worklist;
  }

  /**
   * Receives study arrival notification from PACS.
   * Matches by accession, updates images JSON, and sets status = 'images_received'.
   */
  static async receiveStudyFromPacs(hospitalId: string, input: PacsStudyReceivedInput) {
    const study = await prisma.imagingStudy.findFirst({
      where: { hospitalId, accessionNo: input.accession },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', `Imaging study with accession ${input.accession} not found`);
    }

    const currentImages = (study.images as any) || {};
    const updatedImages = {
      ...currentImages,
      study_instance_uid: input.study_instance_uid,
      series_count: input.series_count ?? currentImages.series_count ?? 1,
      image_count: input.image_count ?? currentImages.image_count ?? 1,
      viewer_url: input.viewer_url ?? currentImages.viewer_url ?? null,
      station_ae_title: input.station_ae_title ?? currentImages.station_ae_title ?? null,
      pacs_received_at: new Date().toISOString(),
    };

    const nextStatus = ['to_schedule', 'scheduled', 'checked_in', 'in_progress', 'scanned'].includes(
      study.status
    )
      ? 'images_received'
      : study.status;

    const updatedStudy = await prisma.imagingStudy.update({
      where: { id: study.id },
      data: {
        images: updatedImages,
        status: nextStatus,
      },
    });

    if (study.orderIds && study.orderIds.length > 0) {
      await prisma.serviceOrder.updateMany({
        where: { id: { in: study.orderIds }, hospitalId },
        data: { radStatus: nextStatus },
      });
    }

    await audit({
      hospitalId,
      action: 'pacs.study_received',
      module: 'radiology',
      userRole: 'pacs',
      entityId: study.id,
      newValues: {
        accession: input.accession,
        study_instance_uid: input.study_instance_uid,
        status: nextStatus,
      },
    });

    return updatedStudy;
  }

  /**
   * Generates a viewer link (short-lived signed URL or PACS web viewer URL).
   */
  static async generateViewerLink(hospitalId: string, studyId: string, userId: string) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    const images = (study.images as any) || {};
    let viewerUrl = images.viewer_url ?? null;

    // If template configured in hospital_settings 'pacs'
    const pacsSetting = await prisma.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId, section: 'pacs' } },
    });
    const pacsVal = (pacsSetting?.value as any) || {};

    if (!viewerUrl && pacsVal.viewer_url_template && images.study_instance_uid) {
      viewerUrl = pacsVal.viewer_url_template
        .replace('{study_instance_uid}', images.study_instance_uid)
        .replace('{accession}', study.accessionNo);
    }

    // Generate short-lived signed HMAC token if signing secret is provided
    let signedViewerUrl = viewerUrl;
    if (viewerUrl && pacsVal.signing_secret) {
      const expires = Math.floor(Date.now() / 1000) + (pacsVal.url_expiry_seconds || 3600);
      const signature = crypto
        .createHmac('sha256', pacsVal.signing_secret)
        .update(`${study.accessionNo}:${expires}`)
        .digest('hex');
      const delimiter = viewerUrl.includes('?') ? '&' : '?';
      signedViewerUrl = `${viewerUrl}${delimiter}token=${signature}&expires=${expires}`;
    }

    await audit({
      userId,
      hospitalId,
      action: 'radiology.viewer_opened',
      module: 'radiology',
      entityId: study.id,
      newValues: { accession: study.accessionNo },
    });

    return {
      accession_no: study.accessionNo,
      study_instance_uid: images.study_instance_uid ?? null,
      viewer_url: signedViewerUrl,
      files: images.files ?? [],
      key_images: images.key_images ?? [],
    };
  }

  /**
   * Direct upload fallback for hospitals without a PACS.
   */
  static async uploadStudyFiles(
    hospitalId: string,
    studyId: string,
    userId: string,
    files: Express.Multer.File[]
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    const fileEntries = files.map((f) => ({
      original_name: f.originalname,
      filename: f.filename,
      path: f.path,
      size: f.size,
      mime_type: f.mimetype,
      uploaded_at: new Date().toISOString(),
      uploaded_by: userId,
    }));

    const images = (study.images as any) || {};
    const existingFiles = Array.isArray(images.files) ? images.files : [];
    const mergedFiles = [...existingFiles, ...fileEntries];

    const nextStatus = ['to_schedule', 'scheduled', 'checked_in', 'in_progress', 'scanned'].includes(
      study.status
    )
      ? 'images_received'
      : study.status;

    const updatedStudy = await prisma.imagingStudy.update({
      where: { id: studyId },
      data: {
        images: {
          ...images,
          files: mergedFiles,
        },
        status: nextStatus,
      },
    });

    if (study.orderIds && study.orderIds.length > 0) {
      await prisma.serviceOrder.updateMany({
        where: { id: { in: study.orderIds }, hospitalId },
        data: { radStatus: nextStatus },
      });
    }

    await audit({
      userId,
      hospitalId,
      action: 'radiology.files_uploaded',
      module: 'radiology',
      entityId: study.id,
      newValues: { uploaded_count: files.length },
    });

    return {
      study: updatedStudy,
      uploaded_files: fileEntries,
    };
  }
}
