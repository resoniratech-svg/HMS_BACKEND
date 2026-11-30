import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { alertOnAbnormalVitals } from '../common/vitalsAlerts';
import { createEscalatingAlert } from '../../clinical/escalation/escalation.service';
import { istDayRange } from './istDay';
import { RecordIcuChartInput, RecordNicuChartInput } from './icu.schemas';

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

type Reading = { obsType: string; valueNum?: number; valueText?: string; unit?: string; subType?: string; note?: string };

// Readings checked against the hospital vital thresholds
const VITAL_TYPES = ['pulse', 'bp_sys', 'bp_dia', 'spo2', 'temp', 'rr', 'gcs'];

/**
 * Record ICU Flow Sheet (ventilator, sedation, GCS, haemodynamics, vitals). Abnormal readings alert the duty
 * doctor through the shared vitals path.
 */
export async function recordIcuChart(
  hospitalId: string,
  encounterId: string,
  nurseUserId: string,
  userRole: string,
  input: RecordIcuChartInput,
) {
  const encounter = await loadOpenEncounter(hospitalId, encounterId);

  const now = new Date();
  const downtime = input.downtimeEntry ?? false;
  const readings: Reading[] = [];
  const num = (obsType: string, v: number | undefined, unit: string, subType?: string) =>
    v !== undefined && readings.push({ obsType, valueNum: v, unit, subType });

  if (input.ventMode) readings.push({ obsType: 'vent_mode', valueText: input.ventMode });
  num('fio2', input.fio2, '%');
  num('peep', input.peep, 'cmH2O');
  num('vent_rate', input.ventRate, '/min');
  num('tidal_volume', input.tidalVolume, 'ml');
  num('sedation', input.rassScore, 'RASS', 'rass');
  num('gcs', input.gcs, '/15');
  num('pain', input.painScore, '/10');
  num('pulse', input.pulse, 'bpm');
  num('bp_sys', input.bpSys, 'mmHg');
  num('bp_dia', input.bpDia, 'mmHg');
  num('map', input.map, 'mmHg');
  num('cvp', input.cvp, 'cmH2O');
  num('spo2', input.spo2, '%');
  num('temp', input.temp, '°C');
  num('rr', input.rr, '/min');
  num('etco2', input.etco2, 'mmHg');

  await prisma.observation.createMany({
    data: readings.map((r) => ({
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      ...r,
      note: r.note ?? 'ICU chart',
      recordedAt: now,
      recordedBy: nurseUserId,
      recordedRole: userRole,
      downtimeEntry: downtime,
    })),
  });

  const { abnormal, alertId } = await alertOnAbnormalVitals(
    hospitalId,
    encounter.id,
    readings.filter((r) => VITAL_TYPES.includes(r.obsType) && r.valueNum !== undefined).map((r) => ({ obsType: r.obsType, valueNum: r.valueNum! })),
    { source: 'icu_chart', downtimeEntry: downtime },
  );

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.icu_chart_recorded',
    entityId: encounter.id,
    newValues: { ventMode: input.ventMode, fio2: input.fio2, peep: input.peep, rassScore: input.rassScore, recordedCount: readings.length, abnormal },
  });

  return { success: true, recordedCount: readings.length, recordedAt: now, abnormal, alertId };
}

const ICU_TYPES = ['vent_mode', 'fio2', 'peep', 'vent_rate', 'tidal_volume', 'sedation', 'gcs', 'pain', 'pulse', 'bp_sys', 'bp_dia', 'map', 'cvp', 'spo2', 'temp', 'rr', 'etco2'];

function mapObs(obs: any) {
  return {
    id: obs.id.toString(),
    obsType: obs.obsType,
    subType: obs.subType,
    value: obs.valueNum !== null ? Number(obs.valueNum) : obs.valueText,
    unit: obs.unit,
    note: obs.note,
    recordedAt: obs.recordedAt,
    recordedRole: obs.recordedRole,
  };
}

/**
 * Retrieve ICU Flow Sheet: one IST calendar day (?date=YYYY-MM-DD) or the last `hours` hours.
 */
export async function getIcuFlowSheet(hospitalId: string, encounterId: string, hours = 24, date?: string) {
  const range = date ? istDayRange(date) : { start: new Date(Date.now() - hours * 3600000), end: new Date(Date.now() + 60000) };
  const observations = await prisma.observation.findMany({
    where: { hospitalId, encounterId, status: 'valid', obsType: { in: ICU_TYPES }, recordedAt: { gte: range.start, lt: range.end } },
    orderBy: { recordedAt: 'desc' },
  });
  return observations.map(mapObs);
}

/**
 * Record NICU Flow Sheet: vitals (HR, SpO2, RR, skin temperature), daily weight when weighed, incubator
 * temperature, phototherapy, feeds and parent visits / KMC. Abnormal readings (age-independent thresholds) and
 * feed intolerance alert the duty doctor.
 */
export async function recordNicuChart(
  hospitalId: string,
  encounterId: string,
  nurseUserId: string,
  userRole: string,
  input: RecordNicuChartInput,
) {
  const encounter = await loadOpenEncounter(hospitalId, encounterId);

  const now = new Date();
  const downtime = input.downtimeEntry ?? false;
  const readings: Reading[] = [];

  if (input.weightGrams !== undefined) {
    readings.push({ obsType: 'weight', valueNum: input.weightGrams / 1000, unit: 'kg', note: `Daily weight: ${input.weightGrams} g` });
  }
  if (input.heartRate !== undefined) readings.push({ obsType: 'pulse', valueNum: input.heartRate, unit: 'bpm' });
  if (input.spo2 !== undefined) readings.push({ obsType: 'spo2', valueNum: input.spo2, unit: '%' });
  if (input.rr !== undefined) readings.push({ obsType: 'rr', valueNum: input.rr, unit: '/min' });
  if (input.skinTemp !== undefined) readings.push({ obsType: 'temp', subType: 'skin', valueNum: input.skinTemp, unit: '°C' });
  if (input.incubatorTemp !== undefined) readings.push({ obsType: 'temp', subType: 'incubator', valueNum: input.incubatorTemp, unit: '°C' });
  if (input.phototherapy) {
    readings.push({
      obsType: 'phototherapy',
      valueText: input.phototherapyType || 'active',
      note: `Phototherapy active (${input.phototherapyType || 'standard'})`,
    });
  }

  let feedIntolerance = false;
  if (input.feed) {
    readings.push({
      obsType: 'feed',
      subType: input.feed.feedType,
      valueNum: input.feed.volumeMl,
      unit: 'ml',
      note: `Route: ${input.feed.route}, Tolerance: ${input.feed.tolerance}${input.feed.residueMl ? ` (Residue: ${input.feed.residueMl}ml)` : ''}`,
    });
    readings.push({ obsType: 'intake', subType: 'feed', valueNum: input.feed.volumeMl, unit: 'ml', note: `NICU feed: ${input.feed.feedType}` });
    feedIntolerance =
      input.feed.tolerance === 'vomited' ||
      input.feed.tolerance === 'distension' ||
      (input.feed.residueMl !== undefined && input.feed.residueMl > input.feed.volumeMl * 0.5);
  }
  if (input.kmcMinutes !== undefined) readings.push({ obsType: 'kmc', valueNum: input.kmcMinutes, unit: 'min', note: 'Kangaroo mother care' });

  const visit = input.parentVisit;
  const visitDetails = visit === true ? { visitor: null, relation: null } : visit && typeof visit === 'object' ? visit : null;
  if (visitDetails) {
    readings.push({
      obsType: 'parent_visit',
      valueText: visitDetails.relation ?? 'parent',
      note: JSON.stringify({ ...visitDetails, kmcMinutes: input.kmcMinutes ?? null }),
    });
  }

  await prisma.observation.createMany({
    data: readings.map((r) => ({
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      ...r,
      recordedAt: now,
      recordedBy: nurseUserId,
      recordedRole: userRole,
      downtimeEntry: downtime,
    })),
  });

  // Incubator air temperature is equipment, not the baby
  const vitals = readings
    .filter((r) => VITAL_TYPES.includes(r.obsType) && r.subType !== 'incubator' && r.valueNum !== undefined)
    .map((r) => ({ obsType: r.obsType, valueNum: r.valueNum! }));
  const { abnormal, alertId } = await alertOnAbnormalVitals(hospitalId, encounter.id, vitals, {
    source: 'nicu_chart',
    downtimeEntry: downtime,
    paediatric: true,
  });

  let feedAlertId: string | null = null;
  if (feedIntolerance && !downtime) {
    const alert = await createEscalatingAlert(hospitalId, {
      encounterId: encounter.id,
      alertType: 'nicu_feed_intolerance',
      level: 2,
      message: `NICU feed intolerance for ${encounter.patient.fullName}: ${input.feed!.tolerance}${
        input.feed!.residueMl ? ` with ${input.feed!.residueMl} ml gastric residue` : ''
      }. Paediatrician review.`,
      window: 'nurse_to_doctor',
      startRole: 'duty_doctor',
      alsoNotify: ['primary_consultant'],
      sourceType: 'nicu_chart',
      sourceId: encounter.id,
    });
    feedAlertId = alert.id;
  }

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.nicu_chart_recorded',
    entityId: encounter.id,
    newValues: {
      weightGrams: input.weightGrams ?? null,
      phototherapy: input.phototherapy,
      feedVolume: input.feed?.volumeMl ?? null,
      feedTolerance: input.feed?.tolerance ?? null,
      parentVisit: !!visitDetails,
      abnormal,
    },
  });

  return {
    success: true,
    weightGrams: input.weightGrams ?? null,
    feedRecorded: !!input.feed,
    feedIntoleranceAlert: feedIntolerance,
    parentVisitRecorded: !!visitDetails,
    abnormal,
    alertIds: [alertId, feedAlertId].filter(Boolean),
    recordedCount: readings.length,
    recordedAt: now,
  };
}

const NICU_TYPES = ['weight', 'temp', 'pulse', 'spo2', 'rr', 'phototherapy', 'feed', 'intake', 'kmc', 'parent_visit'];

/**
 * Retrieve NICU Flow Sheet for one IST day (?date=YYYY-MM-DD, default today) with the latest weight.
 */
export async function getNicuFlowSheet(hospitalId: string, encounterId: string, date?: string) {
  const { start, end } = istDayRange(date);
  const [observations, lastWeight] = await Promise.all([
    prisma.observation.findMany({
      where: { hospitalId, encounterId, status: 'valid', obsType: { in: NICU_TYPES }, recordedAt: { gte: start, lt: end } },
      orderBy: { recordedAt: 'desc' },
    }),
    prisma.observation.findFirst({
      where: { hospitalId, encounterId, status: 'valid', obsType: 'weight', recordedAt: { lt: end } },
      orderBy: { recordedAt: 'desc' },
    }),
  ]);
  const rows = observations.map(mapObs);
  return {
    date: date ?? null,
    observations: rows,
    latestWeightGrams: lastWeight?.valueNum !== null && lastWeight?.valueNum !== undefined ? Math.round(Number(lastWeight.valueNum) * 1000) : null,
    feedTotalMl: rows.filter((r) => r.obsType === 'feed').reduce((sum, r) => sum + Number(r.value ?? 0), 0),
    parentVisits: rows.filter((r) => r.obsType === 'parent_visit').length,
  };
}
