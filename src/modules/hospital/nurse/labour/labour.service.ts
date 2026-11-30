import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { alertOnAbnormalVitals } from '../common/vitalsAlerts';
import { createEscalatingAlert } from '../../clinical/escalation/escalation.service';
import { registerNewborn } from '../../reception/patients/patients.service';
import { createEncounterCore } from '../../core/encounters.core';
import { PartographEntryInput, DeliveryRecordInput, PostnatalEntryInput } from './labour.schemas';

function createError(message: string, status: number, code: string) {
  return Object.assign(new Error(message), { status, code });
}

async function loadOpenEncounter(hospitalId: string, encounterId: string) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });
  if (!encounter) throw createError('Encounter not found', 404, 'NOT_FOUND');
  if (['closed', 'cancelled', 'discharged', 'expired', 'merged'].includes(encounter.status)) {
    throw createError(`Encounter is ${encounter.status}`, 409, 'ENCOUNTER_CLOSED');
  }
  return encounter;
}

// Active phase starts at 4 cm; dilatation should then advance >= 1 cm/hour (WHO alert line), the action line
// is 4 hours to the right of it
const ACTIVE_PHASE_CM = 4;
const ACTION_LINE_HOURS = 4;

/**
 * Where the current dilatation sits against the partograph alert / action lines.
 */
export function cervicalProgress(
  activeStart: { cm: number; at: Date } | null,
  current: { cm: number; at: Date },
): { status: 'latent' | 'normal' | 'alert_line' | 'action_line'; expectedCm: number | null; hoursInActive: number } {
  if (!activeStart || current.cm >= 10) return { status: activeStart ? 'normal' : 'latent', expectedCm: null, hoursInActive: 0 };
  const hours = (current.at.getTime() - activeStart.at.getTime()) / 3600000;
  const expectedCm = Math.min(10, activeStart.cm + hours);
  const actionCm = Math.min(10, activeStart.cm + Math.max(0, hours - ACTION_LINE_HOURS));
  let status: 'normal' | 'alert_line' | 'action_line' = 'normal';
  if (hours > ACTION_LINE_HOURS && current.cm < actionCm) status = 'action_line';
  else if (current.cm < expectedCm) status = 'alert_line';
  return { status, expectedCm: Number(expectedCm.toFixed(1)), hoursInActive: Number(hours.toFixed(2)) };
}

/**
 * Record Partograph Progression Entry: dilatation, fetal heart, contractions, liquor and maternal vitals.
 * Abnormal readings alert through the shared vitals path; meconium liquor and delayed cervical progress (alert /
 * action line crossed) alert the duty doctor with the obstetric consultant notified.
 */
export async function recordPartographEntry(
  hospitalId: string,
  encounterId: string,
  nurseUserId: string,
  userRole: string,
  input: PartographEntryInput,
) {
  const encounter = await loadOpenEncounter(hospitalId, encounterId);

  const now = new Date();
  const downtime = input.downtimeEntry ?? false;
  const base = {
    hospitalId,
    patientId: encounter.patientId,
    encounterId: encounter.id,
    recordedAt: now,
    recordedBy: nurseUserId,
    recordedRole: userRole,
    downtimeEntry: downtime,
  };

  const previousCervix = await prisma.observation.findMany({
    where: { hospitalId, encounterId: encounter.id, obsType: 'cervix_cm', status: 'valid' },
    orderBy: { recordedAt: 'asc' },
    select: { valueNum: true, recordedAt: true },
  });
  const lastCm = previousCervix.length ? Number(previousCervix[previousCervix.length - 1].valueNum) : null;
  if (lastCm !== null && input.cervixCm < lastCm) {
    throw createError(`Cervical dilatation cannot go back from ${lastCm} cm to ${input.cervixCm} cm`, 400, 'VALIDATION_ERROR');
  }
  const activeStartObs = previousCervix.find((o) => Number(o.valueNum) >= ACTIVE_PHASE_CM);
  const activeStart = activeStartObs
    ? { cm: Number(activeStartObs.valueNum), at: activeStartObs.recordedAt }
    : input.cervixCm >= ACTIVE_PHASE_CM
      ? { cm: input.cervixCm, at: now }
      : null;
  const progress = cervicalProgress(activeStart, { cm: input.cervixCm, at: now });

  const vitals: Array<{ obsType: string; valueNum: number; unit: string }> = [{ obsType: 'fetal_hr', valueNum: input.fetalHeartRate, unit: 'bpm' }];
  if (input.maternalBpSys !== undefined) vitals.push({ obsType: 'bp_sys', valueNum: input.maternalBpSys, unit: 'mmHg' });
  if (input.maternalBpDia !== undefined) vitals.push({ obsType: 'bp_dia', valueNum: input.maternalBpDia, unit: 'mmHg' });
  if (input.maternalPulse !== undefined) vitals.push({ obsType: 'pulse', valueNum: input.maternalPulse, unit: 'bpm' });

  const isFetalDistress = input.fetalHeartRate < 110 || input.fetalHeartRate > 160 || input.liquor === 'meconium_stained';

  const note = await prisma.$transaction(async (tx) => {
    await tx.observation.createMany({
      data: [
        { ...base, obsType: 'cervix_cm', valueNum: input.cervixCm, unit: 'cm' },
        {
          ...base,
          obsType: 'contractions',
          valueNum: input.contractionsFreqPer10Min,
          unit: '/10min',
          note: `${input.contractionsFreqPer10Min} contractions in 10 mins, duration ${input.contractionDurationSec}s`,
        },
        {
          ...base,
          obsType: 'liquor',
          valueText: input.liquor,
          note: `Liquor: ${input.liquor}${input.moulding ? `, Moulding: ${input.moulding}` : ''}`,
        },
        ...vitals.map((v) => ({ ...base, ...v })),
      ],
    });

    return tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        noteType: 'partograph_summary',
        freeText: `Partograph Entry: Cervix ${input.cervixCm}cm, FHR ${input.fetalHeartRate} bpm (${input.liquor})`,
        authorId: nurseUserId,
        authorRole: userRole,
        content: {
          cervixCm: input.cervixCm,
          fetalHeartRate: input.fetalHeartRate,
          contractionsFreqPer10Min: input.contractionsFreqPer10Min,
          contractionDurationSec: input.contractionDurationSec,
          liquor: input.liquor,
          moulding: input.moulding ?? null,
          oxytocin:
            input.oxytocinUnitsPerLitre !== undefined
              ? { units: input.oxytocinUnitsPerLitre, dropsPerMin: input.oxytocinDropsPerMin ?? null }
              : null,
          notes: input.notes ?? null,
          isFetalDistress,
          progress,
        },
        downtimeEntry: downtime,
        status: 'signed',
        signedAt: now,
      },
    });
  });

  const alertIds: string[] = [];
  const vitalsAlert = await alertOnAbnormalVitals(hospitalId, encounter.id, vitals, {
    source: 'partograph',
    sourceId: note.id,
    downtimeEntry: downtime,
    level: input.fetalHeartRate < 110 || input.fetalHeartRate > 160 ? 3 : undefined,
  });
  if (vitalsAlert.alertId) alertIds.push(vitalsAlert.alertId);

  if (!downtime && input.liquor === 'meconium_stained') {
    const alert = await createEscalatingAlert(hospitalId, {
      encounterId: encounter.id,
      alertType: 'fetal_distress_alert',
      level: 3,
      message: `Meconium-stained liquor for ${encounter.patient.fullName} (FHR ${input.fetalHeartRate} bpm). Obstetrician review now.`,
      window: 'nurse_to_doctor',
      startRole: 'duty_doctor',
      alsoNotify: ['primary_consultant'],
      sourceType: 'partograph',
      sourceId: note.id,
    });
    alertIds.push(alert.id);
  }

  if (!downtime && (progress.status === 'alert_line' || progress.status === 'action_line')) {
    const alert = await createEscalatingAlert(hospitalId, {
      encounterId: encounter.id,
      alertType: progress.status === 'action_line' ? 'labour_action_line_crossed' : 'labour_delayed_progress',
      level: progress.status === 'action_line' ? 3 : 2,
      message: `Delayed cervical progress for ${encounter.patient.fullName}: ${input.cervixCm} cm after ${progress.hoursInActive} h in active labour (expected ${progress.expectedCm} cm; ${progress.status.replace('_', ' ')} crossed).`,
      window: 'nurse_to_doctor',
      startRole: 'duty_doctor',
      alsoNotify: ['primary_consultant'],
      sourceType: 'partograph',
      sourceId: encounter.id,
      dedupe: true,
    });
    alertIds.push(alert.id);
  }

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.partograph_recorded',
    entityId: encounter.id,
    newValues: {
      cervixCm: input.cervixCm,
      fetalHeartRate: input.fetalHeartRate,
      liquor: input.liquor,
      isFetalDistress,
      progress: progress.status,
      abnormal: vitalsAlert.abnormal,
    },
  });

  return { success: true, partographNoteId: note.id, isFetalDistress, progress, alertIds, recordedAt: now };
}

/**
 * Record the delivery (Module 19). The baby is registered through the reception newborn registration (counter
 * UHID, linked to the mother) and admitted on its own encounter under the mother's; APGAR scores are charted on
 * the baby's encounter.
 */
export async function recordDelivery(
  hospitalId: string,
  encounterId: string,
  nurseUserId: string,
  userRole: string,
  input: DeliveryRecordInput,
) {
  const motherEncounter = await loadOpenEncounter(hospitalId, encounterId);
  if (motherEncounter.patient.gender && motherEncounter.patient.gender !== 'female') {
    throw createError('Delivery can only be recorded on a female patient', 400, 'VALIDATION_ERROR');
  }

  const now = new Date();
  const deliveryTime = input.deliveredAt ? new Date(input.deliveredAt) : now;
  if (deliveryTime.getTime() > now.getTime() + 5 * 60000) throw createError('Delivery time cannot be in the future', 400, 'VALIDATION_ERROR');
  const downtime = input.downtimeEntry ?? false;

  // 1. Baby registered and admitted with the mother (rooming-in on her bed)
  let baby: { id: string; patientNo: string; fullName: string } | null = null;
  let babyEncounter: Awaited<ReturnType<typeof createEncounterCore>> | null = null;
  if (input.createBabyEncounter !== false) {
    baby = await registerNewborn(
      hospitalId,
      {
        motherPatientId: motherEncounter.patientId,
        gender: input.babyGender === 'ambiguous' ? 'other' : input.babyGender,
        timeOfBirth: deliveryTime.toISOString(),
        birthWeightKg: Number((input.birthWeightGrams / 1000).toFixed(3)),
        notes: `Born ${input.deliveryMode.replace(/_/g, ' ')} (${motherEncounter.encounterNo})`,
      },
      nurseUserId,
    );
    babyEncounter = await createEncounterCore(
      hospitalId,
      {
        patientId: baby.id,
        encounterType: 'ipd',
        branchId: motherEncounter.branchId,
        departmentId: motherEncounter.departmentId,
        doctorUserId: motherEncounter.doctorUserId,
        parentEncounterId: motherEncounter.id,
        currentBedId: motherEncounter.currentBedId,
        payer: (motherEncounter.payer as Record<string, any>) ?? undefined,
        admission: { reason: 'Newborn', born_at: deliveryTime.toISOString(), mother_encounter_id: motherEncounter.id },
      },
      nurseUserId,
    );
    await prisma.encounter.update({
      where: { id: babyEncounter.id },
      data: { status: 'admitted', admittedAt: deliveryTime, arrivedAt: deliveryTime },
    });
  }

  const note = await prisma.$transaction(async (tx) => {
    const created = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: motherEncounter.patientId,
        encounterId: motherEncounter.id,
        noteType: 'delivery_nursing',
        freeText: `Labour Room Delivery Record: ${input.deliveryMode.toUpperCase()} (${input.babyGender}, ${input.birthWeightGrams}g)`,
        authorId: nurseUserId,
        authorRole: userRole,
        content: {
          deliveredAt: deliveryTime.toISOString(),
          deliveryMode: input.deliveryMode,
          perineum: input.perineum,
          bloodLossMl: input.bloodLossMl,
          placentaComplete: input.placentaComplete,
          oxytocicGiven: input.oxytocicGiven,
          babyGender: input.babyGender,
          birthWeightGrams: input.birthWeightGrams,
          apgar1Min: input.apgar1Min,
          apgar5Min: input.apgar5Min,
          resuscitationRequired: input.resuscitationRequired,
          babyPatientId: baby?.id ?? null,
          babyEncounterId: babyEncounter?.id ?? null,
          notes: input.notes ?? null,
        },
        downtimeEntry: downtime,
        status: 'signed',
        signedAt: now,
      },
    });

    // APGAR and birth weight belong to the baby; without a baby record they stay on the mother's chart
    const target = babyEncounter && baby ? { patientId: baby.id, encounterId: babyEncounter.id } : { patientId: motherEncounter.patientId, encounterId: motherEncounter.id };
    const obs = { hospitalId, ...target, recordedBy: nurseUserId, recordedRole: userRole, downtimeEntry: downtime };
    await tx.observation.createMany({
      data: [
        { ...obs, obsType: 'apgar', subType: '1min', valueNum: input.apgar1Min, unit: '/10', note: `1-Minute APGAR: ${input.apgar1Min}/10`, recordedAt: new Date(deliveryTime.getTime() + 60000) },
        { ...obs, obsType: 'apgar', subType: '5min', valueNum: input.apgar5Min, unit: '/10', note: `5-Minute APGAR: ${input.apgar5Min}/10`, recordedAt: new Date(deliveryTime.getTime() + 5 * 60000) },
        { ...obs, obsType: 'weight', valueNum: input.birthWeightGrams / 1000, unit: 'kg', note: 'Birth weight', recordedAt: deliveryTime },
      ],
    });
    // Mother: blood loss charted as output
    await tx.observation.create({
      data: {
        hospitalId,
        patientId: motherEncounter.patientId,
        encounterId: motherEncounter.id,
        obsType: 'output',
        subType: 'blood_loss',
        valueNum: input.bloodLossMl,
        unit: 'ml',
        recordedAt: deliveryTime,
        recordedBy: nurseUserId,
        recordedRole: userRole,
        downtimeEntry: downtime,
      },
    });
    return created;
  });

  const alertIds: string[] = [];
  if (!downtime && (input.resuscitationRequired || input.apgar5Min < 7)) {
    const alert = await createEscalatingAlert(hospitalId, {
      encounterId: babyEncounter?.id ?? motherEncounter.id,
      patientId: baby?.id ?? motherEncounter.patientId,
      alertType: 'neonatal_resuscitation_required',
      level: 3,
      message: `Newborn of ${motherEncounter.patient.fullName} needs paediatric review: APGAR ${input.apgar1Min}/${input.apgar5Min}${input.resuscitationRequired ? ', resuscitated' : ''}.`,
      window: 'nurse_to_doctor',
      startRole: 'duty_doctor',
      alsoNotify: ['primary_consultant'],
      sourceType: 'delivery',
      sourceId: note.id,
    });
    alertIds.push(alert.id);
  }
  // Postpartum haemorrhage: >= 500 ml vaginal, >= 1000 ml caesarean
  const pphLimit = input.deliveryMode === 'cesarean' ? 1000 : 500;
  if (!downtime && input.bloodLossMl >= pphLimit) {
    const alert = await createEscalatingAlert(hospitalId, {
      encounterId: motherEncounter.id,
      alertType: 'postpartum_haemorrhage',
      level: 3,
      message: `Postpartum haemorrhage for ${motherEncounter.patient.fullName}: ${input.bloodLossMl} ml blood loss.`,
      window: 'nurse_to_doctor',
      startRole: 'duty_doctor',
      alsoNotify: ['primary_consultant'],
      sourceType: 'delivery',
      sourceId: note.id,
    });
    alertIds.push(alert.id);
  }

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.delivery_recorded',
    entityId: motherEncounter.id,
    newValues: {
      deliveryMode: input.deliveryMode,
      birthWeightGrams: input.birthWeightGrams,
      babyGender: input.babyGender,
      babyPatientId: baby?.id ?? null,
      babyEncounterId: babyEncounter?.id ?? null,
    },
  });

  return {
    success: true,
    deliveryNoteId: note.id,
    baby: baby ? { id: baby.id, patientNo: baby.patientNo, fullName: baby.fullName } : null,
    babyEncounter: babyEncounter ? { id: babyEncounter.id, encounterNo: babyEncounter.encounterNo, parentEncounterId: motherEncounter.id } : null,
    alertIds,
  };
}

/**
 * Postnatal checks for the mother or the newborn (each on its own encounter). Abnormal vitals alert; heavy /
 * foul lochia, an infected cord or marked jaundice alert the duty doctor.
 */
export async function recordPostnatalEntry(
  hospitalId: string,
  encounterId: string,
  nurseUserId: string,
  userRole: string,
  input: PostnatalEntryInput,
) {
  const encounter = await loadOpenEncounter(hospitalId, encounterId);
  const isNewborn = !!encounter.parentEncounterId && !!encounter.patient.motherPatientId;
  if (input.subject === 'baby' && !isNewborn) throw createError('This encounter is not a newborn encounter', 400, 'VALIDATION_ERROR');
  if (input.subject === 'mother' && isNewborn) throw createError('This is the baby\'s encounter; chart the mother on hers', 400, 'VALIDATION_ERROR');

  const now = new Date();
  const downtime = input.downtimeEntry ?? false;
  const readings: Array<{ obsType: string; valueNum: number; unit: string }> = [];
  const push = (obsType: string, v: number | undefined, unit: string) => v !== undefined && readings.push({ obsType, valueNum: v, unit });
  push('temp', input.temp, '°C');
  if (input.subject === 'mother') {
    push('bp_sys', input.bpSys, 'mmHg');
    push('bp_dia', input.bpDia, 'mmHg');
    push('pulse', input.pulse, 'bpm');
    push('fundal_height', input.fundalHeightCm, 'cm');
  } else {
    push('pulse', input.heartRate, 'bpm');
    push('rr', input.rr, '/min');
    push('spo2', input.spo2, '%');
    push('weight', input.weightGrams !== undefined ? input.weightGrams / 1000 : undefined, 'kg');
  }

  const findings =
    input.subject === 'mother'
      ? { fundusFirm: input.fundusFirm, lochia: input.lochia, perineumCondition: input.perineumCondition, breastfeeding: input.breastfeeding }
      : { feeding: input.feeding, cord: input.cord, jaundice: input.jaundice, urinePassed: input.urinePassed, stoolPassed: input.stoolPassed };

  const note = await prisma.$transaction(async (tx) => {
    if (readings.length) {
      await tx.observation.createMany({
        data: readings.map((r) => ({
          hospitalId,
          patientId: encounter.patientId,
          encounterId: encounter.id,
          ...r,
          note: `Postnatal (${input.subject})`,
          recordedAt: now,
          recordedBy: nurseUserId,
          recordedRole: userRole,
          downtimeEntry: downtime,
        })),
      });
    }
    return tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        noteType: 'nursing_note',
        freeText: `Postnatal check (${input.subject})`,
        authorId: nurseUserId,
        authorRole: userRole,
        content: { subType: 'postnatal', subject: input.subject, readings, findings, notes: input.notes ?? null },
        downtimeEntry: downtime,
        status: 'signed',
        signedAt: now,
      },
    });
  });

  const alertIds: string[] = [];
  const vitalsAlert = await alertOnAbnormalVitals(
    hospitalId,
    encounter.id,
    readings.filter((r) => !['weight', 'fundal_height'].includes(r.obsType)),
    { source: 'postnatal', sourceId: note.id, downtimeEntry: downtime, paediatric: input.subject === 'baby' },
  );
  if (vitalsAlert.alertId) alertIds.push(vitalsAlert.alertId);

  const concerns: string[] = [];
  if (input.lochia === 'heavy' || input.lochia === 'foul_smelling' || input.lochia === 'clots') concerns.push(`lochia ${input.lochia.replace('_', ' ')}`);
  if (input.fundusFirm === false) concerns.push('uterus not firm');
  if (input.perineumCondition === 'infected' || input.perineumCondition === 'gaping') concerns.push(`perineum ${input.perineumCondition}`);
  if (input.cord === 'bleeding' || input.cord === 'infected') concerns.push(`cord ${input.cord}`);
  if (input.jaundice === 'marked') concerns.push('marked jaundice');
  if (input.feeding === 'poor') concerns.push('poor feeding');
  if (!downtime && concerns.length) {
    const alert = await createEscalatingAlert(hospitalId, {
      encounterId: encounter.id,
      alertType: 'postnatal_concern',
      level: 2,
      message: `Postnatal concern (${input.subject}) for ${encounter.patient.fullName}: ${concerns.join(', ')}.`,
      window: 'nurse_to_doctor',
      startRole: 'duty_doctor',
      alsoNotify: ['primary_consultant'],
      sourceType: 'postnatal',
      sourceId: note.id,
    });
    alertIds.push(alert.id);
  }

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.postnatal_recorded',
    entityId: encounter.id,
    newValues: { subject: input.subject, readings: readings.length, concerns, abnormal: vitalsAlert.abnormal },
  });

  return { success: true, noteId: note.id, subject: input.subject, abnormal: vitalsAlert.abnormal, concerns, alertIds };
}

/**
 * Retrieve Partograph Timeline (with the current position against the alert line)
 */
export async function getPartographTimeline(hospitalId: string, encounterId: string) {
  const obs = await prisma.observation.findMany({
    where: {
      hospitalId,
      encounterId,
      status: 'valid',
      obsType: { in: ['cervix_cm', 'fetal_hr', 'contractions', 'liquor', 'apgar', 'bp_sys', 'bp_dia', 'pulse'] },
    },
    orderBy: { recordedAt: 'asc' },
  });

  return obs.map((o) => ({
    id: o.id.toString(),
    obsType: o.obsType,
    value: o.valueNum !== null ? Number(o.valueNum) : o.valueText,
    unit: o.unit,
    note: o.note,
    recordedAt: o.recordedAt,
  }));
}
