import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { toDateOnly, addDays } from '../../../../utils/dates';
import { randomUUID } from 'crypto';
import { RecordIntakeInput, RecordOutputInput, RecordIoInput } from './intakeOutput.schemas';
import { getCurrentShift, getUrineOutputSettings } from '../common/clinicalSettings';
import { createEscalatingAlert } from '../../clinical/escalation/escalation.service';

const IST_OFFSET_MS = 330 * 60000;
const CHARTABLE_STATUSES = ['admitted', 'discharge_advised', 'open', 'in_consultation', 'awaiting_results', 'booked'];

const httpError = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code });

interface IoEntry {
  obsType: 'intake' | 'output';
  subType: string;
  volumeMl: number;
  recordedAt?: string;
  downtimeEntry?: boolean;
  note?: string;
  character?: string;
}

async function recordIoEntry(hospitalId: string, encounterId: string, userId: string, userRole: string, entry: IoEntry) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });
  const downtime = !!entry.downtimeEntry;
  if (!CHARTABLE_STATUSES.includes(encounter.status) && !downtime) {
    throw httpError(409, 'ENCOUNTER_NOT_ACTIVE', `Encounter is ${encounter.status}; intake / output can only be back-entered as a downtime entry`);
  }

  const recordedAt = entry.recordedAt ? new Date(entry.recordedAt) : new Date();
  if (recordedAt.getTime() > Date.now() + 5 * 60000) {
    throw httpError(400, 'VALIDATION_ERROR', 'recordedAt cannot be in the future');
  }
  const note = [entry.character, entry.note].filter(Boolean).join(' · ').slice(0, 200) || null;

  const obs = await prisma.observation.create({
    data: {
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      setId: randomUUID(),
      obsType: entry.obsType,
      subType: entry.subType,
      valueNum: entry.volumeMl,
      valueText: `${entry.volumeMl} mL`,
      unit: 'ml',
      note,
      downtimeEntry: downtime,
      recordedAt,
      recordedBy: userId,
      recordedRole: userRole,
      status: 'valid',
    },
  });

  await audit({
    userId,
    hospitalId,
    action: `nurse.${entry.obsType}.recorded`,
    module: 'nurse',
    entityId: String(obs.id),
    newValues: {
      encounterId: encounter.id,
      subType: entry.subType,
      volumeMl: entry.volumeMl,
      downtimeEntry: downtime,
      performedAt: recordedAt.toISOString(),
    },
  });

  const lowUrine = entry.obsType === 'output' && entry.subType === 'urine' && !downtime
    ? await checkUrineOutput(hospitalId, encounter.id)
    : null;

  return {
    success: true,
    observation: {
      ...obs,
      id: String(obs.id),
      correctedById: obs.correctedById !== null ? String(obs.correctedById) : null,
      valueNum: Number(obs.valueNum),
    },
    lowUrineOutput: lowUrine,
  };
}

/**
 * Records an intake fluid event.
 */
export async function recordIntake(
  hospitalId: string,
  encounterId: string,
  userId: string,
  userRole: string,
  input: RecordIntakeInput,
) {
  return recordIoEntry(hospitalId, encounterId, userId, userRole, { obsType: 'intake', ...input });
}

/**
 * Records an output fluid event.
 */
export async function recordOutput(
  hospitalId: string,
  encounterId: string,
  userId: string,
  userRole: string,
  input: RecordOutputInput,
) {
  return recordIoEntry(hospitalId, encounterId, userId, userRole, { obsType: 'output', ...input });
}

/**
 * POST /encounters/:id/io (PART T4): one intake or output entry; sub_type from the spec lists.
 */
export async function recordIo(hospitalId: string, encounterId: string, userId: string, userRole: string, input: RecordIoInput) {
  const { type, ...rest } = input;
  return recordIoEntry(hospitalId, encounterId, userId, userRole, { obsType: type, ...rest });
}

/**
 * Urine output below the hospital's rate (default 0.5 ml/kg/h) over its window, when the alert is enabled and the
 * patient's weight is known; one open alert per encounter (escalation chain from the assigned nurse).
 */
export async function checkUrineOutput(hospitalId: string, encounterId: string, now: Date = new Date()) {
  const settings = await getUrineOutputSettings(hospitalId);
  if (!settings.enabled) return null;

  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    select: { id: true, patientId: true, admittedAt: true, createdAt: true },
  });
  if (!encounter) return null;
  const weightObs = await prisma.observation.findFirst({
    where: { hospitalId, patientId: encounter.patientId, obsType: 'weight', status: 'valid' },
    orderBy: { recordedAt: 'desc' },
  });
  const weightKg = weightObs?.valueNum !== null && weightObs?.valueNum !== undefined ? Number(weightObs.valueNum) : null;
  if (!weightKg || weightKg <= 0) return null;

  // The window must be fully charted: the patient has been under observation for at least the window
  const windowStart = new Date(now.getTime() - settings.windowHours * 3600000);
  const observedSince = encounter.admittedAt ?? encounter.createdAt;
  if (observedSince > windowStart) return null;

  const agg = await prisma.observation.aggregate({
    where: { hospitalId, encounterId, obsType: 'output', subType: 'urine', status: 'valid', recordedAt: { gte: windowStart, lte: now } },
    _sum: { valueNum: true },
  });
  const urineMl = agg._sum.valueNum !== null ? Number(agg._sum.valueNum) : 0;
  const rate = Number((urineMl / weightKg / settings.windowHours).toFixed(2));
  if (rate >= settings.mlPerKgPerHour) return { low: false, rate, urineMl, windowHours: settings.windowHours };

  const alert = await createEscalatingAlert(hospitalId, {
    encounterId,
    alertType: 'low_urine_output',
    level: 2,
    message: `Low urine output: ${urineMl} ml in ${settings.windowHours} h (${rate} ml/kg/h, weight ${weightKg} kg)`,
    window: 'abnormal_vitals',
    sourceType: 'urine_output',
    sourceId: encounterId,
    dedupe: true,
  });
  return { low: true, rate, urineMl, windowHours: settings.windowHours, alertId: alert.id };
}

function totals(records: Array<{ obsType: string; valueNum: unknown; recordedAt: Date; subType: string | null }>, from: Date, to: Date) {
  let intake = 0;
  let output = 0;
  const intakeBy: Record<string, number> = {};
  const outputBy: Record<string, number> = {};
  for (const r of records) {
    if (r.recordedAt < from || r.recordedAt > to) continue;
    const val = r.valueNum !== null && r.valueNum !== undefined ? Number(r.valueNum) : 0;
    const sub = r.subType || 'other';
    if (r.obsType === 'intake') {
      intake += val;
      intakeBy[sub] = (intakeBy[sub] || 0) + val;
    } else {
      output += val;
      outputBy[sub] = (outputBy[sub] || 0) + val;
    }
  }
  return {
    periodStart: from,
    periodEnd: to,
    totalIntakeMl: intake,
    totalOutputMl: output,
    netBalanceMl: intake - output,
    breakdown: { intake: intakeBy, output: outputBy },
  };
}

/**
 * Running balance: current shift (hospital 'shifts' settings, IST), rolling 24 h and IST calendar day,
 * with breakdown by sub-type and recent entries.
 */
export async function getIntakeOutputBalance(hospitalId: string, encounterId: string, now: Date = new Date()) {
  const shift = await getCurrentShift(hospitalId, now);
  const last24h = new Date(now.getTime() - 24 * 3600000);
  const istToday = new Date(toDateOnly(now).getTime() - IST_OFFSET_MS);
  const from = new Date(Math.min(last24h.getTime(), shift.start.getTime(), istToday.getTime()));

  const allRecords = await prisma.observation.findMany({
    where: {
      hospitalId,
      encounterId,
      obsType: { in: ['intake', 'output'] },
      status: 'valid',
      recordedAt: { gte: from, lte: now },
    },
    orderBy: { recordedAt: 'desc' },
  });

  const rolling = totals(allRecords, last24h, now);
  const today = totals(allRecords, istToday, addDays(istToday, 1));
  const current = totals(allRecords, shift.start, now);

  return {
    encounterId,
    twentyFourHourRolling: rolling,
    todayCumulative: { date: toDateOnly(now).toISOString().slice(0, 10), ...today },
    currentShift: { shiftName: shift.name, shiftStart: shift.start, shiftEnd: shift.end, ...current },
    breakdown24h: rolling.breakdown,
    recentEntries: allRecords.slice(0, 20).map((r) => ({
      id: String(r.id),
      obsType: r.obsType,
      subType: r.subType,
      volumeMl: r.valueNum ? Number(r.valueNum) : 0,
      note: r.note,
      recordedAt: r.recordedAt,
      enteredAt: r.enteredAt,
      recordedBy: r.recordedBy,
      downtimeEntry: r.downtimeEntry,
    })),
  };
}

/**
 * GET /encounters/:id/io-balance?period=shift|24h|today
 */
export async function getIoBalanceForPeriod(hospitalId: string, encounterId: string, period: 'shift' | '24h' | 'today', now: Date = new Date()) {
  const full = await getIntakeOutputBalance(hospitalId, encounterId, now);
  const selected = period === 'shift' ? full.currentShift : period === 'today' ? full.todayCumulative : full.twentyFourHourRolling;
  return { encounterId, period, ...selected, currentShift: full.currentShift.shiftName };
}
