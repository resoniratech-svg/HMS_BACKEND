import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import {
  CreateIcuDailyNoteInput,
  LogDeviceTrackingInput,
  LogTitrationInput,
  CreateDeliveryNoteInput,
  CreateNewbornExamInput,
} from './icu.schemas';

/**
 * Creates and signs an ICU Daily Assessment note with structured multi-organ system review.
 */
export async function recordIcuDailyNote(
  hospitalId: string,
  doctorUserId: string,
  doctorRole: string,
  input: CreateIcuDailyNoteInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
    include: { patient: true },
  });

  if (!encounter) {
    throw new Error('Encounter not found');
  }

  const now = new Date();

  const note = await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      noteType: 'icu_daily',
      content: {
        neuro: input.neuro,
        cardio: input.cardio,
        resp: input.resp,
        renal: input.renal,
        giNutrition: input.giNutrition,
        infectionHeme: input.infectionHeme,
        linesDevices: input.linesDevices ?? [],
        dailyGoals: input.dailyGoals ?? [],
        clinicalNotes: input.clinicalNotes ?? null,
      },
      freeText: input.clinicalNotes ?? null,
      authorId: doctorUserId,
      authorRole: doctorRole,
      writtenAt: now,
      appliesAt: now,
      status: 'signed',
      signedAt: now,
    },
  });

  await audit({
    userId: doctorUserId,
    hospitalId,
    action: 'icu.daily_assessment_signed',
    module: 'icu',
    entityId: encounter.id,
    newValues: { noteId: note.id },
  });

  return note;
}

/**
 * Logs or updates an invasive device tracking record (e.g. CVC, ET Tube, Foley, Arterial Line).
 */
export async function logDeviceTracking(
  hospitalId: string,
  doctorUserId: string,
  input: LogDeviceTrackingInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
  });

  if (!encounter) {
    throw new Error('Encounter not found');
  }

  const now = new Date();

  const obs = await prisma.observation.create({
    data: {
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      obsType: 'device',
      valueText: `${input.deviceType.toUpperCase()} at ${input.site} (${input.status})`.slice(0, 100),
      status: 'valid',
      recordedBy: doctorUserId,
      recordedRole: 'doctor',
      recordedAt: now,
    },
  });

  await audit({
    userId: doctorUserId,
    hospitalId,
    action: 'icu.device_logged',
    module: 'icu',
    entityId: encounter.id,
    newValues: { deviceType: input.deviceType, site: input.site, status: input.status },
  });

  return { ...obs, id: obs.id.toString() };
}

/**
 * Logs a vasoactive / inotrope / sedative drug titration event in ICU.
 */
export async function logTitrationRecord(
  hospitalId: string,
  doctorUserId: string,
  input: LogTitrationInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
  });

  if (!encounter) {
    throw new Error('Encounter not found');
  }

  const now = new Date();

  const obs = await prisma.observation.create({
    data: {
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      obsType: 'titration',
      valueText: `${input.drugName} ${input.dose} @ ${input.rateMlHr} mL/hr`.slice(0, 100),
      valueNum: input.rateMlHr,
      unit: 'mL/hr',
      status: 'valid',
      recordedBy: doctorUserId,
      recordedRole: 'doctor',
      recordedAt: now,
    },
  });

  await audit({
    userId: doctorUserId,
    hospitalId,
    action: 'icu.titration_logged',
    module: 'icu',
    entityId: encounter.id,
    newValues: { drugName: input.drugName, dose: input.dose, rateMlHr: input.rateMlHr },
  });

  return { ...obs, id: obs.id.toString() };
}

/**
 * Records and signs a Delivery Note (maternal & newborn birth event).
 */
export async function recordDeliveryNote(
  hospitalId: string,
  doctorUserId: string,
  doctorRole: string,
  input: CreateDeliveryNoteInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
  });

  if (!encounter) {
    throw new Error('Encounter not found');
  }

  const now = new Date();

  const note = await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      noteType: 'delivery',
      content: {
        deliveryTime: input.deliveryTime,
        deliveryType: input.deliveryType,
        maternalComplications: input.maternalComplications ?? [],
        perinealTear: input.perinealTear ?? null,
        placentaStatus: input.placentaStatus ?? null,
        bloodLossMl: input.bloodLossMl ?? null,
        baby: input.baby,
      },
      freeText: `Delivery via ${input.deliveryType}. Baby ${input.baby.gender}, birth weight ${input.baby.birthWeightKg} kg, APGAR ${input.baby.apgar1Min}/${input.baby.apgar5Min}.`,
      authorId: doctorUserId,
      authorRole: doctorRole,
      writtenAt: now,
      appliesAt: now,
      status: 'signed',
      signedAt: now,
    },
  });

  // If NICU transfer indicated, emit high priority alert
  if (input.baby.nicuTransfer) {
    await prisma.alert.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        level: 3,
        alertType: 'nicu_admission_required',
        message: `Newborn transferred to NICU: ${input.baby.nicuReason || 'Respiratory distress / Prematurity'}. APGAR ${input.baby.apgar1Min}/${input.baby.apgar5Min}.`,
        status: 'open',
      },
    });
  }

  await audit({
    userId: doctorUserId,
    hospitalId,
    action: 'maternity.delivery_note_signed',
    module: 'maternity',
    entityId: encounter.id,
    newValues: { deliveryType: input.deliveryType, apgar5Min: input.baby.apgar5Min, noteId: note.id },
  });

  return note;
}

/**
 * Records and signs a comprehensive Newborn Examination note and stores pediatric baseline measurements.
 */
export async function recordNewbornExam(
  hospitalId: string,
  doctorUserId: string,
  doctorRole: string,
  input: CreateNewbornExamInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
  });

  if (!encounter) {
    throw new Error('Encounter not found');
  }

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    // 1. Create newborn_exam clinical note
    const note = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        noteType: 'newborn_exam',
        content: {
          gestationalAgeWeeks: input.gestationalAgeWeeks,
          ballardScore: input.ballardScore ?? null,
          birthWeightKg: input.birthWeightKg,
          headCircumferenceCm: input.headCircumferenceCm,
          lengthCm: input.lengthCm,
          vitals: input.vitals,
          generalAppearance: input.generalAppearance ?? null,
          systemicExam: input.systemicExam as any,
          congenitalAnomalies: input.congenitalAnomalies ?? [],
          plan: input.plan ?? null,
        },
        freeText: input.plan ?? null,
        authorId: doctorUserId,
        authorRole: doctorRole,
        writtenAt: now,
        appliesAt: now,
        status: 'signed',
        signedAt: now,
      },
    });

    // 2. Store baseline observations (weight, height, head circumference)
    await tx.observation.createMany({
      data: [
        {
          hospitalId,
          patientId: encounter.patientId,
          encounterId: encounter.id,
          obsType: 'weight',
          valueNum: input.birthWeightKg,
          unit: 'kg',
          status: 'valid',
          recordedBy: doctorUserId,
          recordedRole: doctorRole || 'doctor',
          recordedAt: now,
        },
        {
          hospitalId,
          patientId: encounter.patientId,
          encounterId: encounter.id,
          obsType: 'height',
          valueNum: input.lengthCm,
          unit: 'cm',
          status: 'valid',
          recordedBy: doctorUserId,
          recordedRole: doctorRole || 'doctor',
          recordedAt: now,
        },
        {
          hospitalId,
          patientId: encounter.patientId,
          encounterId: encounter.id,
          obsType: 'head_circ',
          valueNum: input.headCircumferenceCm,
          unit: 'cm',
          status: 'valid',
          recordedBy: doctorUserId,
          recordedRole: doctorRole || 'doctor',
          recordedAt: now,
        },
      ],
    });

    await audit({
      userId: doctorUserId,
      hospitalId,
      action: 'nicu.newborn_exam_signed',
      module: 'nicu',
      entityId: encounter.id,
      newValues: {
        gestationalAgeWeeks: input.gestationalAgeWeeks,
        birthWeightKg: input.birthWeightKg,
        noteId: note.id,
      },
    });

    return note;
  });
}
