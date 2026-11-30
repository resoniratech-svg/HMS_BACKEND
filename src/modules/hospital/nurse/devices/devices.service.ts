import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { createEscalatingAlert } from '../../clinical/escalation/escalation.service';
import {
  InsertDeviceInput,
  CheckDeviceInput,
  RemoveDeviceInput,
  WoundAssessmentInput,
  AttachWoundPhotoInput,
} from './devices.schemas';

const HOUR = 3600000;

function httpError(status: number, code: string, message: string) {
  return Object.assign(new Error(message), { status, code });
}

// Hours between site checks / reviews by device type; hospital_settings 'clinical'.device_review_hours overrides
export const DEFAULT_DEVICE_REVIEW_HOURS: Record<string, number> = {
  iv_cannula: 72,
  central_line: 168,
  urinary_catheter: 168,
  ng_tube: 168,
  drain: 24,
  tracheostomy: 24,
  wound: 48,
  pressure_sore: 48,
  other: 24,
};

export async function deviceReviewHours(hospitalId: string, deviceType: string): Promise<number> {
  const row = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'clinical' } },
  });
  const configured = (((row?.value ?? {}) as Record<string, any>).device_review_hours ?? {}) as Record<string, number>;
  const h = Number(configured[deviceType] ?? DEFAULT_DEVICE_REVIEW_HOURS[deviceType] ?? 24);
  return h > 0 ? h : 24;
}

// Site checks are due every shift (12 h) at most, sooner when the device review interval is shorter
const SITE_CHECK_HOURS = 12;

/**
 * Inserts a patient invasive device (IV line, CVC, catheter, drain, etc.).
 */
export async function insertPatientDevice(
  hospitalId: string,
  encounterId: string,
  userId: string,
  userRole: string,
  input: InsertDeviceInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });

  const now = new Date();
  const insertedAt = input.insertedAt ? new Date(input.insertedAt) : now;

  const reviewHours = await deviceReviewHours(hospitalId, input.deviceType);
  const reviewDueAt = input.reviewDueAt
    ? new Date(input.reviewDueAt)
    : new Date(insertedAt.getTime() + reviewHours * HOUR);
  const taskNo = await getNextSequenceNumber(hospitalId, 'task');

  const device = await prisma.$transaction(async (tx) => {
    // 1. Create patient device record
    const dev = await tx.patientDevice.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        deviceType: input.deviceType,
        site: input.site,
        size: input.size || null,
        insertedAt,
        insertedBy: userId,
        reviewDueAt,
        details: (input.details as any) || {},
        checks: [],
        status: 'active',
      },
    });

    // 2. Automatically generate shift site check task
    await tx.task.create({
      data: {
        hospitalId,
        taskNo,
        taskType: 'nursing',
        title: `Site Inspection & Dressing Check: ${input.deviceType} (${input.site})`,
        priority: 'normal',
        sourceType: 'patient_device',
        sourceId: dev.id,
        encounterId: encounter.id,
        patientId: encounter.patientId,
        assignedUserId: userId,
        createdBy: userId,
        dueAt: new Date(now.getTime() + Math.min(SITE_CHECK_HOURS, reviewHours) * HOUR),
        status: 'pending',
      },
    });

    return dev;
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.device.inserted',
    module: 'nurse',
    entityId: device.id,
    newValues: {
      encounterId: encounter.id,
      patientNo: encounter.patient.patientNo,
      deviceType: input.deviceType,
      site: input.site,
      size: input.size,
      reviewDueAt,
    },
  });

  return device;
}

/**
 * Records a site check on one device: appended under a row lock, the device's review_due_at advances by its
 * type interval, and only this device's open site-check task is closed. Complications alert the doctor.
 */
export async function recordDeviceSiteCheck(
  hospitalId: string,
  deviceId: string,
  userId: string,
  userRole: string,
  input: CheckDeviceInput,
) {
  const found = await prisma.patientDevice.findFirst({
    where: { id: deviceId, hospitalId },
    include: { encounter: { include: { patient: true, currentBed: true } } },
  });
  if (!found) throw httpError(404, 'NOT_FOUND', 'Device not found');
  if (found.status !== 'active') throw httpError(409, 'DEVICE_NOT_ACTIVE', `Device is ${found.status}`);

  const now = new Date();
  const reviewHours = await deviceReviewHours(hospitalId, found.deviceType);
  const checkRecord = {
    checkedAt: now.toISOString(),
    checkedBy: userId,
    redness: !!input.redness,
    swelling: !!input.swelling,
    tenderness: !!input.tenderness,
    phlebitisScore: input.phlebitisScore ?? 0,
    dressingIntact: input.dressingIntact ?? true,
    patency: input.patency ?? true,
    drainageMl: input.drainageMl ?? null,
    notes: input.notes || null,
  };
  const nextReviewAt = new Date(now.getTime() + reviewHours * HOUR);
  const taskNo = await getNextSequenceNumber(hospitalId, 'task');

  const updated = await prisma.$transaction(async (tx) => {
    // Row lock: concurrent checks append in turn instead of overwriting each other
    const locked = await tx.$queryRaw<Array<{ status: string; checks: unknown }>>`
      SELECT status, checks FROM patient_devices WHERE id = ${found.id}::uuid AND hospital_id = ${hospitalId}::uuid FOR UPDATE`;
    if (!locked[0] || locked[0].status !== 'active') throw httpError(409, 'DEVICE_NOT_ACTIVE', 'Device is no longer active');
    const checks = Array.isArray(locked[0].checks) ? (locked[0].checks as any[]) : [];

    const dev = await tx.patientDevice.update({
      where: { id: found.id },
      data: { checks: [...checks, checkRecord] as any, reviewDueAt: nextReviewAt },
    });

    // This device's open site-check task is done; the next one is due next shift
    await tx.task.updateMany({
      where: { hospitalId, sourceType: 'patient_device', sourceId: found.id, status: { in: ['pending', 'in_progress'] } },
      data: { status: 'done', completedAt: now, details: { completed_by: userId } },
    });
    await tx.task.create({
      data: {
        hospitalId,
        taskNo,
        taskType: 'nursing',
        title: `Site Inspection & Dressing Check: ${found.deviceType} (${found.site ?? ''})`.slice(0, 200),
        priority: 'normal',
        sourceType: 'patient_device',
        sourceId: found.id,
        encounterId: found.encounterId,
        patientId: found.patientId,
        assignedUserId: userId,
        createdBy: userId,
        dueAt: new Date(now.getTime() + Math.min(SITE_CHECK_HOURS, reviewHours) * HOUR),
        status: 'pending',
      },
    });
    return dev;
  });

  // Phlebitis / Complication Escalation Rule
  const phlebitis = input.phlebitisScore ?? 0;
  const isInfectionSuspected = !!(input.redness && input.swelling && input.tenderness);
  const hasComplication = phlebitis >= 2 || isInfectionSuspected;

  let alertRecord: any = null;
  if (hasComplication) {
    const reasonMsg = isInfectionSuspected
      ? `Signs of infection detected (redness, swelling, tenderness) at ${found.site}`
      : `VIP Phlebitis Scale score is ${phlebitis} (moderate/severe) at ${found.site}`;
    alertRecord = await createEscalatingAlert(hospitalId, {
      encounterId: found.encounterId,
      patientId: found.patientId,
      alertType: 'device_complication',
      level: phlebitis >= 3 ? 2 : 1,
      message: `Device complication: bed ${found.encounter.currentBed?.code || 'N/A'}, ${found.deviceType}: ${reasonMsg}. Review / line removal advised.`,
      window: 'nurse_to_doctor',
      startRole: 'duty_doctor',
      alsoNotify: ['treating_doctor'],
      sourceType: 'device',
      sourceId: found.id,
      dedupe: true,
    });
  }

  await audit({
    userId,
    hospitalId,
    action: 'nurse.device.checked',
    module: 'nurse',
    entityId: found.id,
    newValues: {
      deviceId: found.id,
      deviceType: found.deviceType,
      phlebitisScore: phlebitis,
      hasComplication,
      reviewDueAt: nextReviewAt,
    },
  });

  return {
    success: true,
    deviceId: updated.id,
    checkRecord,
    reviewDueAt: updated.reviewDueAt,
    hasComplication,
    alert: alertRecord,
  };
}

/**
 * Removes a patient invasive device.
 */
export async function removePatientDevice(
  hospitalId: string,
  deviceId: string,
  userId: string,
  userRole: string,
  input: RemoveDeviceInput,
) {
  const device = await prisma.patientDevice.findFirst({
    where: { id: deviceId, hospitalId },
  });
  if (!device) throw httpError(404, 'NOT_FOUND', 'Device not found');

  const now = new Date();
  const removedAt = input.removedAt ? new Date(input.removedAt) : now;
  if (removedAt > now) throw httpError(400, 'VALIDATION_ERROR', 'removedAt cannot be in the future');
  if (device.insertedAt && removedAt < device.insertedAt) {
    throw httpError(400, 'VALIDATION_ERROR', 'removedAt cannot be before insertion');
  }

  // Only once, and only from active (a concurrent removal loses)
  const res = await prisma.patientDevice.updateMany({
    where: { id: device.id, hospitalId, status: 'active' },
    data: {
      status: 'removed',
      removedAt,
      removedBy: userId,
      removalReason: input.removalReason,
    },
  });
  if (res.count === 0) throw httpError(409, 'DEVICE_NOT_ACTIVE', `Device is already ${device.status === 'active' ? 'removed' : device.status}`);
  const updated = (await prisma.patientDevice.findUnique({ where: { id: device.id } }))!;

  // Its site checks stop
  await prisma.task.updateMany({
    where: { hospitalId, sourceType: 'patient_device', sourceId: device.id, status: { in: ['pending', 'in_progress'] } },
    data: { status: 'cancelled', comment: 'Device removed' },
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.device.removed',
    module: 'nurse',
    entityId: device.id,
    newValues: {
      deviceId: device.id,
      deviceType: device.deviceType,
      site: device.site,
      removalReason: input.removalReason,
      removedAt,
    },
  });

  return {
    success: true,
    deviceId: updated.id,
    status: 'removed',
    removalReason: updated.removalReason,
    removedAt: updated.removedAt,
  };
}

/**
 * Retrieves all patient devices with days in situ calculation.
 */
export async function getPatientDevices(hospitalId: string, encounterId: string, status?: string) {
  const where: any = { hospitalId, encounterId };
  if (status && status !== 'all') {
    where.status = status;
  }

  const devices = await prisma.patientDevice.findMany({
    where,
    include: {
      inserter: { select: { id: true, name: true, role: true } },
      remover: { select: { id: true, name: true, role: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const now = new Date();

  return devices.map((d) => {
    let daysInSitu = 0;
    if (d.insertedAt) {
      const end = d.removedAt || now;
      daysInSitu = Number(((end.getTime() - d.insertedAt.getTime()) / 86400000).toFixed(1));
    }

    const checks = (d.checks as any[]) || [];
    const latestCheck = checks.length > 0 ? checks[checks.length - 1] : null;

    return {
      id: d.id,
      deviceType: d.deviceType,
      site: d.site,
      size: d.size,
      insertedAt: d.insertedAt,
      insertedBy: d.inserter?.name || null,
      reviewDueAt: d.reviewDueAt,
      isReviewOverdue: d.reviewDueAt ? d.reviewDueAt < now && d.status === 'active' : false,
      daysInSitu,
      status: d.status,
      removedAt: d.removedAt,
      removedBy: d.remover?.name || null,
      removalReason: d.removalReason,
      details: d.details,
      checksCount: checks.length,
      latestCheck,
    };
  });
}

/**
 * Records wound staging and assessment.
 */
export async function recordWoundAssessment(
  hospitalId: string,
  encounterId: string,
  userId: string,
  userRole: string,
  input: WoundAssessmentInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });

  const now = new Date();
  const reviewDueDays = input.reviewDueDays || 2; // assess every 2 days
  const reviewDueAt = new Date(now.getTime() + reviewDueDays * 24 * 3600000);

  const woundDetails = {
    woundStage: input.woundStage,
    lengthCm: input.lengthCm,
    widthCm: input.widthCm,
    depthCm: input.depthCm || 0,
    areaSqCm: Number((input.lengthCm * input.widthCm).toFixed(2)),
    tunneling: !!input.tunneling,
    exudate: input.exudate,
    exudateType: input.exudateType,
    woundBed: input.woundBed,
    treatmentPlan: input.treatmentPlan,
    dressingType: input.dressingType,
    assessedAt: now.toISOString(),
    assessedBy: userId,
    photos: [],
  };

  const woundTaskNo = await getNextSequenceNumber(hospitalId, 'task');
  const device = await prisma.$transaction(async (tx) => {
    // 1. Store as wound device record
    const dev = await tx.patientDevice.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        deviceType: input.woundType ?? 'wound',
        site: input.site,
        size: `${input.lengthCm}x${input.widthCm}x${input.depthCm || 0} cm`,
        insertedAt: now,
        insertedBy: userId,
        reviewDueAt,
        details: woundDetails,
        status: 'active',
      },
    });

    // 2. Schedule next wound dressing & re-assessment task
    await tx.task.create({
      data: {
        hospitalId,
        taskNo: woundTaskNo,
        sourceType: 'patient_device',
        sourceId: dev.id,
        createdBy: userId,
        taskType: 'nursing',
        title: `Wound Care & Dressing: ${input.site} (${input.woundStage})`,
        priority: input.woundStage === 'stage_3' || input.woundStage === 'stage_4' ? 'high' : 'normal',
        encounterId: encounter.id,
        patientId: encounter.patientId,
        assignedUserId: userId,
        dueAt: reviewDueAt,
        status: 'pending',
      },
    });

    return dev;
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.wound.assessed',
    module: 'nurse',
    entityId: device.id,
    newValues: {
      encounterId: encounter.id,
      patientNo: encounter.patient.patientNo,
      site: input.site,
      stage: input.woundStage,
      area: woundDetails.areaSqCm,
    },
  });

  return {
    success: true,
    woundId: device.id,
    site: input.site,
    woundStage: input.woundStage,
    areaSqCm: woundDetails.areaSqCm,
    nextReviewDueAt: reviewDueAt,
    details: woundDetails,
  };
}

/**
 * Attaches a photo to a wound or pressure-sore record: an uploaded file (multipart "photo") or a stored file key.
 * Appended under a row lock so concurrent uploads are all kept.
 */
export async function attachWoundPhoto(
  hospitalId: string,
  woundDeviceId: string,
  userId: string,
  input: Partial<AttachWoundPhotoInput>,
  file?: { filename: string; mimetype: string; size: number },
) {
  const device = await prisma.patientDevice.findFirst({ where: { id: woundDeviceId, hospitalId } });
  if (!device) throw httpError(404, 'NOT_FOUND', 'Device not found');
  if (!['wound', 'pressure_sore'].includes(device.deviceType)) {
    throw httpError(409, 'NOT_A_WOUND', 'Photos can be attached to wounds and pressure sores only');
  }
  if (device.status !== 'active') throw httpError(409, 'DEVICE_NOT_ACTIVE', `Wound record is ${device.status}`);
  const photoUrl = file ? `nurse-photos/${file.filename}` : input.photoUrl;
  if (!photoUrl) throw httpError(400, 'VALIDATION_ERROR', 'A photo file or photoUrl is required');

  const now = new Date();
  const photoEntry = {
    photoUrl,
    caption: input.caption || 'Wound progress photo',
    mimeType: file?.mimetype ?? null,
    sizeBytes: file?.size ?? null,
    uploadedAt: now.toISOString(),
    uploadedBy: userId,
  };

  const photos = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ details: unknown }>>`
      SELECT details FROM patient_devices WHERE id = ${device.id}::uuid AND hospital_id = ${hospitalId}::uuid FOR UPDATE`;
    const details = ((locked[0]?.details ?? {}) as Record<string, any>) || {};
    const list = [...(Array.isArray(details.photos) ? details.photos : []), photoEntry];
    await tx.patientDevice.update({ where: { id: device.id }, data: { details: { ...details, photos: list } } });
    return list;
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.wound.photo_attached',
    module: 'nurse',
    entityId: device.id,
    newValues: {
      woundId: device.id,
      photoUrl,
    },
  });

  return {
    success: true,
    woundId: device.id,
    totalPhotos: photos.length,
    latestPhoto: photoEntry,
  };
}
