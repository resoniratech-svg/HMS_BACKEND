import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { randomUUID } from 'crypto';
import { RecordVitalsInput, CorrectVitalInput } from './vitals.schemas';
import {
  EwsResult,
  EwsTable,
  DEFAULT_EWS_TABLE,
  scoreEws,
  getEwsTable,
  isOutOfNormalRange,
  ageInYears,
} from '../../clinical/observations/ews';
import { recomputeSetEws } from '../../clinical/observations/observations.service';
import { alertOnAbnormalVitals } from '../common/vitalsAlerts';
import { evaluateNurseAccess } from '../common/nurseAccess';
import { getVitalsScheduleSettings } from '../common/clinicalSettings';

export type { EwsResult } from '../../clinical/observations/ews';

const httpError = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code });

/**
 * Calculates the early-warning score (NEWS2 by default; hospital table when given) for adults.
 */
export function calculateNEWS2(input: RecordVitalsInput, table: EwsTable = DEFAULT_EWS_TABLE): EwsResult | null {
  return scoreEws(input, table);
}

/**
 * Calculates PEWS for pediatric patients.
 */
export function calculatePEWS(input: RecordVitalsInput): EwsResult | null {
  const { pewsBehavior, pewsCardiovascular, pewsRespiratory } = input;
  if (
    pewsBehavior === undefined &&
    pewsCardiovascular === undefined &&
    pewsRespiratory === undefined
  ) {
    return null;
  }

  const breakdown: Record<string, number> = {
    behavior: pewsBehavior ?? 0,
    cardiovascular: pewsCardiovascular ?? 0,
    respiratory: pewsRespiratory ?? 0,
  };

  const score = breakdown.behavior + breakdown.cardiovascular + breakdown.respiratory;
  const singleParameterExtreme =
    (pewsBehavior ?? 0) === 3 ||
    (pewsCardiovascular ?? 0) === 3 ||
    (pewsRespiratory ?? 0) === 3;

  let riskLevel: 'low' | 'medium' | 'high' = 'low';
  if (score >= 5) {
    riskLevel = 'high';
  } else if (score >= 3 || singleParameterExtreme) {
    riskLevel = 'medium';
  }

  return {
    score,
    system: 'PEWS',
    riskLevel,
    singleParameterExtreme,
    breakdown,
  };
}

/**
 * Checks whether an observation reading is outside the normal range (same rule as the shared observations API).
 */
export function isAbnormal(obsType: string, valNum?: number | null): boolean {
  return isOutOfNormalRange(obsType, valNum);
}

// Encounter states in which a patient is still on the ward and charted
const CHARTABLE_STATUSES = ['admitted', 'discharge_advised', 'open', 'arrived', 'in_consultation', 'awaiting_results', 'booked'];
// Core readings that make a "vitals set" for scheduling purposes
const CORE_VITALS = ['temp', 'pulse', 'bp_sys', 'rr', 'spo2'];

/**
 * Records a full set of vitals for an encounter (one transaction, one set_id), scores it, flags abnormal readings
 * and raises one escalating alert when thresholds are crossed or the early-warning risk is medium / high.
 */
export async function recordVitalsSet(
  hospitalId: string,
  encounterId: string,
  userId: string,
  userRole: string,
  input: RecordVitalsInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: {
      patient: true,
      currentBed: true,
    },
  });

  const recordedAt = input.recordedAt ? new Date(input.recordedAt) : new Date();
  const downtime = !!input.downtimeEntry;
  if (recordedAt.getTime() > Date.now() + 5 * 60000) {
    throw httpError(400, 'VALIDATION_ERROR', 'recordedAt cannot be in the future');
  }
  if (!CHARTABLE_STATUSES.includes(encounter.status) && !downtime) {
    throw httpError(409, 'ENCOUNTER_NOT_ACTIVE', `Encounter is ${encounter.status}; vitals can only be back-entered as a downtime entry`);
  }

  const setId = randomUUID();

  // Paediatric patients (< 16 years on the day of the reading) are scored with PEWS when its components are
  // recorded; adult NEWS2 is never applied to them
  const paediatric = !!encounter.patient.dob && ageInYears(new Date(encounter.patient.dob), recordedAt) < 16;
  const ewsResult: EwsResult | null = paediatric
    ? calculatePEWS(input)
    : calculateNEWS2(input, await getEwsTable(hospitalId));

  // Auto-calculate BMI if height and weight are provided
  let bmi: number | null = null;
  if (input.height && input.weight) {
    const heightM = input.height / 100;
    bmi = Number((input.weight / (heightM * heightM)).toFixed(1));
  }

  // Build items array
  const obsRecords: Array<{
    obsType: string;
    subType?: string;
    valueNum: number | null;
    valueText: string;
    unit: string | null;
  }> = [];

  if (input.temp !== undefined) obsRecords.push({ obsType: 'temp', valueNum: input.temp, valueText: `${input.temp}`, unit: '°C' });
  if (input.pulse !== undefined) obsRecords.push({ obsType: 'pulse', valueNum: input.pulse, valueText: `${input.pulse}`, unit: 'bpm' });
  if (input.bpSys !== undefined) obsRecords.push({ obsType: 'bp_sys', valueNum: input.bpSys, valueText: `${input.bpSys}`, unit: 'mmHg' });
  if (input.bpDia !== undefined) obsRecords.push({ obsType: 'bp_dia', valueNum: input.bpDia, valueText: `${input.bpDia}`, unit: 'mmHg' });
  if (input.rr !== undefined) obsRecords.push({ obsType: 'rr', valueNum: input.rr, valueText: `${input.rr}`, unit: '/min' });
  if (input.spo2 !== undefined) obsRecords.push({ obsType: 'spo2', valueNum: input.spo2, valueText: `${input.spo2}`, unit: '%' });
  if (input.o2Support !== undefined) obsRecords.push({ obsType: 'o2_support', valueNum: input.o2Support ? 1 : 0, valueText: input.o2Support ? 'oxygen' : 'air', unit: null });
  if (input.o2Flow !== undefined) obsRecords.push({ obsType: 'o2_flow', valueNum: input.o2Flow, valueText: `${input.o2Flow}`, unit: 'L/min' });
  if (input.avpu !== undefined) obsRecords.push({ obsType: 'avpu', valueNum: null, valueText: input.avpu, unit: null });
  if (input.gcs !== undefined) obsRecords.push({ obsType: 'gcs', valueNum: input.gcs, valueText: `${input.gcs}`, unit: 'points' });
  if (input.pain !== undefined) obsRecords.push({ obsType: 'pain', valueNum: input.pain, valueText: `${input.pain}`, unit: '/10' });
  if (input.sugar !== undefined) obsRecords.push({ obsType: 'sugar', valueNum: input.sugar, valueText: `${input.sugar}`, unit: 'mg/dL' });
  if (input.height !== undefined) obsRecords.push({ obsType: 'height', valueNum: input.height, valueText: `${input.height}`, unit: 'cm' });
  if (input.weight !== undefined) obsRecords.push({ obsType: 'weight', valueNum: input.weight, valueText: `${input.weight}`, unit: 'kg' });
  if (bmi !== null) obsRecords.push({ obsType: 'bmi', valueNum: bmi, valueText: `${bmi}`, unit: 'kg/m²' });
  if (ewsResult !== null) {
    obsRecords.push({
      obsType: 'ews',
      subType: ewsResult.system.toLowerCase(),
      valueNum: ewsResult.score,
      valueText: `${ewsResult.score} ${ewsResult.riskLevel}`,
      unit: 'points',
    });
  }
  if (obsRecords.length === 0) {
    throw httpError(400, 'VALIDATION_ERROR', 'At least one vital sign is required');
  }

  // Insert observations into DB
  const created = await prisma.$transaction(async (tx) => {
    const list = [];
    for (const r of obsRecords) {
      const obs = await tx.observation.create({
        data: {
          hospitalId,
          patientId: encounter.patientId,
          encounterId: encounter.id,
          setId,
          obsType: r.obsType,
          subType: r.subType || null,
          valueNum: r.valueNum !== null ? r.valueNum : null,
          valueText: r.valueText,
          unit: r.unit,
          note: input.note || null,
          abnormal: isOutOfNormalRange(r.obsType, r.valueNum),
          downtimeEntry: downtime,
          recordedAt,
          recordedBy: userId,
          recordedRole: userRole,
          status: 'valid',
        },
      });
      list.push(obs);
    }

    // A set completes the one vitals task occurrence it answers (the earliest due up to an hour ahead),
    // never the future schedule
    if (obsRecords.some((r) => CORE_VITALS.includes(r.obsType))) {
      const dueTask = await tx.task.findFirst({
        where: {
          hospitalId,
          encounterId: encounter.id,
          taskType: 'nursing',
          status: { in: ['pending', 'in_progress'] },
          title: { contains: 'vitals', mode: 'insensitive' },
          OR: [{ dueAt: null }, { dueAt: { lte: new Date(recordedAt.getTime() + 3600000) } }],
        },
        orderBy: [{ dueAt: 'asc' }, { createdAt: 'asc' }],
      });
      if (dueTask) {
        await tx.task.update({
          where: { id: dueTask.id },
          data: {
            status: 'done',
            completedAt: recordedAt,
            details: { ...((dueTask.details as Record<string, unknown>) ?? {}), completed_by: userId, vitals_set_id: setId },
          },
        });
      }
    }

    return list;
  });

  const { alertId } = await alertOnAbnormalVitals(
    hospitalId,
    encounter.id,
    obsRecords.map((r) => ({ obsType: r.obsType, valueNum: r.valueNum })),
    {
      source: 'vitals',
      sourceId: setId,
      downtimeEntry: downtime,
      ews: ewsResult ? { score: ewsResult.score, riskLevel: ewsResult.riskLevel, system: ewsResult.system } : null,
      paediatric,
    },
  );
  const triggeredAlert = alertId ? await prisma.alert.findUnique({ where: { id: alertId } }) : null;

  await audit({
    userId,
    hospitalId,
    action: 'nurse.vitals.recorded',
    module: 'nurse',
    entityId: setId,
    newValues: {
      encounterId: encounter.id,
      patientNo: encounter.patient.patientNo,
      ewsScore: ewsResult?.score ?? null,
      ewsRisk: ewsResult?.riskLevel ?? null,
      alertTriggered: !!triggeredAlert,
      downtimeEntry: downtime,
      performedAt: recordedAt.toISOString(),
    },
  });

  return {
    setId,
    recordedAt,
    lateEntry: Date.now() - recordedAt.getTime() > 60 * 60000,
    ewsResult,
    observations: created.map((o) => ({
      ...o,
      id: String(o.id),
      correctedById: o.correctedById !== null ? String(o.correctedById) : null,
      valueNum: o.valueNum !== null ? Number(o.valueNum) : null,
    })),
    alert: triggeredAlert,
  };
}

/**
 * Returns vitals history and trend arrays for chart display, optionally limited to a time range.
 */
export async function getVitalsHistory(hospitalId: string, encounterId: string, range: { from?: Date; to?: Date } = {}) {
  const records = await prisma.observation.findMany({
    where: {
      hospitalId,
      encounterId,
      status: 'valid',
      obsType: {
        in: ['temp', 'pulse', 'bp_sys', 'bp_dia', 'rr', 'spo2', 'o2_support', 'o2_flow', 'avpu', 'pain', 'sugar', 'ews', 'bmi', 'gcs', 'weight', 'height'],
      },
      ...(range.from || range.to
        ? { recordedAt: { ...(range.from ? { gte: range.from } : {}), ...(range.to ? { lte: range.to } : {}) } }
        : {}),
    },
    include: { recorder: { select: { id: true, name: true } } },
    orderBy: { recordedAt: 'asc' },
  });

  // Group by setId
  const setMap = new Map<string, any>();
  for (const r of records) {
    const sId = r.setId || `single-${String(r.id)}`;
    if (!setMap.has(sId)) {
      setMap.set(sId, {
        setId: sId,
        recordedAt: r.recordedAt,
        enteredAt: r.enteredAt,
        recordedBy: r.recordedBy,
        recordedByName: r.recorder?.name ?? null,
        downtimeEntry: r.downtimeEntry,
        readings: {},
      });
    }
    const entry = setMap.get(sId);
    entry.readings[r.obsType] = {
      id: String(r.id),
      valueNum: r.valueNum !== null ? Number(r.valueNum) : null,
      valueText: r.valueText,
      unit: r.unit,
      abnormal: r.abnormal,
      note: r.note,
    };
  }

  const history = Array.from(setMap.values()).sort(
    (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime(),
  );

  return {
    totalSets: history.length,
    latestSet: history[0] || null,
    history,
  };
}

/**
 * Correct an existing vital reading: the original is kept (status 'corrected'), a replacement row points to it
 * (correctedById = original, as in the shared observations API), and the set's early-warning score is recomputed.
 */
export async function correctVitalReading(
  hospitalId: string,
  observationId: string,
  userId: string,
  userRole: string,
  input: CorrectVitalInput,
) {
  if (!/^\d+$/.test(observationId)) throw httpError(404, 'NOT_FOUND', 'Observation not found');
  const idBigInt = BigInt(observationId);
  const hasNum = input.correctedValueNum !== undefined && input.correctedValueNum !== null;
  if (!hasNum && !input.correctedValueText) {
    throw httpError(400, 'VALIDATION_ERROR', 'A corrected value is required');
  }

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.observation.findFirst({
      where: { id: idBigInt, hospitalId },
    });
    if (!existing) throw httpError(404, 'NOT_FOUND', 'Observation not found');
    if (existing.obsType === 'ews' || existing.obsType === 'bmi') {
      throw httpError(400, 'VALIDATION_ERROR', `${existing.obsType} is calculated; correct the readings it is derived from`);
    }

    // Only a valid reading can be corrected, once: the conditional update loses to a concurrent correction
    const claimed = await tx.observation.updateMany({
      where: { id: idBigInt, hospitalId, status: 'valid' },
      data: { status: 'corrected' },
    });
    if (claimed.count === 0) throw httpError(409, 'ALREADY_CORRECTED', 'This reading has already been corrected');

    const newValueNum = hasNum ? input.correctedValueNum! : existing.valueNum !== null ? Number(existing.valueNum) : null;
    const correctedObs = await tx.observation.create({
      data: {
        hospitalId,
        patientId: existing.patientId,
        encounterId: existing.encounterId,
        setId: existing.setId,
        obsType: existing.obsType,
        subType: existing.subType,
        valueNum: newValueNum,
        valueText: input.correctedValueText || (hasNum ? String(input.correctedValueNum) : existing.valueText),
        unit: existing.unit,
        note: `Correction: ${input.reason}`,
        abnormal: isOutOfNormalRange(existing.obsType, newValueNum),
        downtimeEntry: existing.downtimeEntry,
        recordedAt: existing.recordedAt,
        recordedBy: userId,
        recordedRole: userRole,
        status: 'valid',
        correctedById: existing.id,
      },
    });

    const ews = existing.setId ? await recomputeSetEws(tx, hospitalId, existing.setId, userId, userRole) : null;
    return { existing, correctedObs, ews };
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.vital.corrected',
    module: 'nurse',
    entityId: String(result.correctedObs.id),
    oldValues: { observationId: String(idBigInt), valueNum: result.existing.valueNum !== null ? Number(result.existing.valueNum) : null },
    newValues: {
      previousObservationId: String(idBigInt),
      reason: input.reason,
      newValueNum: input.correctedValueNum ?? null,
      recomputedEws: result.ews?.score ?? null,
    },
  });

  return {
    success: true,
    originalObservationId: String(idBigInt),
    correctedObservation: {
      ...result.correctedObs,
      id: String(result.correctedObs.id),
      correctedById: String(result.existing.id),
      valueNum: result.correctedObs.valueNum !== null ? Number(result.correctedObs.valueNum) : null,
    },
    ews: result.ews,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Vitals schedule: doctor monitoring orders, else the ward / bed-type default interval
// ─────────────────────────────────────────────────────────────────────────────

interface MonitoringOrder {
  createdAt: Date;
  serviceCode: string;
  serviceName: string;
  details: unknown;
  status: string;
}

/** Interval in hours from a monitoring order: details.frequency_hours, or "q2h" / "2-hourly" / "every 2 hours" / "hourly" */
export function monitoringIntervalHours(order: Pick<MonitoringOrder, 'details' | 'serviceName'>): number | null {
  const d = (order.details ?? {}) as Record<string, any>;
  if (Number(d.frequency_hours) > 0) return Number(d.frequency_hours);
  if (Number(d.frequency_minutes) > 0) return Number(d.frequency_minutes) / 60;
  const text = `${d.frequency ?? ''} ${order.serviceName ?? ''}`.toLowerCase();
  const q = /\bq\s*(\d+(?:\.\d+)?)\s*h/.exec(text) ?? /(\d+(?:\.\d+)?)\s*-?\s*(?:hourly|hrly|h\b|hours?\b)/.exec(text);
  if (q) return Number(q[1]);
  const mins = /(\d+)\s*-?\s*(?:min|minutes?)\b/.exec(text);
  if (mins) return Number(mins[1]) / 60;
  if (/\bhourly\b/.test(text)) return 1;
  return null;
}

function isVitalsMonitoringOrder(order: MonitoringOrder): boolean {
  const d = (order.details ?? {}) as Record<string, any>;
  if (['vitals', 'monitoring', 'vitals_monitoring'].includes(String(d.task ?? d.kind ?? '').toLowerCase())) return true;
  return /vital|monitor|obs\b|observation/i.test(`${order.serviceCode} ${order.serviceName}`);
}

function monitoringUntil(order: MonitoringOrder): Date | null {
  const d = (order.details ?? {}) as Record<string, any>;
  if (d.until) return new Date(d.until);
  if (Number(d.duration_hours) > 0) return new Date(order.createdAt.getTime() + Number(d.duration_hours) * 3600000);
  return null;
}

export interface VitalsDueItem {
  encounterId: string;
  patientId: string;
  patientNo: string;
  patientName: string;
  bedId: string | null;
  bedName: string;
  wardId: string | null;
  intervalHours: number;
  source: 'monitoring_order' | 'ward_default';
  lastRecordedAt: Date | null;
  dueAt: Date;
  status: 'overdue' | 'due' | 'upcoming';
  minutesOverdue: number;
}

async function computeVitalsSchedule(hospitalId: string, now: Date, wardId?: string): Promise<VitalsDueItem[]> {
  const settings = await getVitalsScheduleSettings(hospitalId);
  const encounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      status: { in: ['admitted', 'discharge_advised'] },
      currentBedId: { not: null },
      ...(wardId ? { currentBed: { parent: { parentId: wardId } } } : {}),
    },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true } },
      currentBed: { select: { id: true, name: true, code: true, parentId: true, attributes: true, parent: { select: { parentId: true } } } },
    },
    take: 1000,
  });
  if (encounters.length === 0) return [];
  const ids = encounters.map((e) => e.id);

  const [orders, lastSets] = await Promise.all([
    prisma.serviceOrder.findMany({
      where: { hospitalId, encounterId: { in: ids }, orderType: 'nursing_task', status: { notIn: ['cancelled', 'completed'] } },
      select: { encounterId: true, createdAt: true, serviceCode: true, serviceName: true, details: true, status: true },
    }),
    prisma.observation.groupBy({
      by: ['encounterId'],
      where: { hospitalId, encounterId: { in: ids }, status: 'valid', obsType: { in: CORE_VITALS } },
      _max: { recordedAt: true },
    }),
  ]);
  const lastByEnc = new Map(lastSets.map((l) => [l.encounterId, l._max.recordedAt]));

  const items: VitalsDueItem[] = [];
  for (const enc of encounters) {
    const active = orders.filter((o) => {
      if (o.encounterId !== enc.id || !isVitalsMonitoringOrder(o)) return false;
      const until = monitoringUntil(o);
      return !until || until > now;
    });
    const orderIntervals = active.map((o) => monitoringIntervalHours(o)).filter((h): h is number => !!h && h > 0);
    const bedType = String(((enc.currentBed?.attributes ?? {}) as Record<string, any>).bed_type_code ?? 'default');
    const intervalHours = orderIntervals.length
      ? Math.min(...orderIntervals)
      : settings.intervalHours[bedType] ?? settings.intervalHours.default;

    const last = lastByEnc.get(enc.id) ?? null;
    const dueAt = last ? new Date(last.getTime() + intervalHours * 3600000) : enc.admittedAt ?? enc.createdAt;
    const minutesLate = (now.getTime() - dueAt.getTime()) / 60000;
    let status: VitalsDueItem['status'] | null = null;
    if (minutesLate > settings.overdueGraceMinutes) status = 'overdue';
    else if (minutesLate >= 0) status = 'due';
    else if (minutesLate >= -60) status = 'upcoming';
    if (!status) continue;

    items.push({
      encounterId: enc.id,
      patientId: enc.patient.id,
      patientNo: enc.patient.patientNo,
      patientName: enc.patient.fullName,
      bedId: enc.currentBed?.id ?? null,
      bedName: enc.currentBed?.name ?? 'Unassigned',
      wardId: enc.currentBed?.parent?.parentId ?? null,
      intervalHours,
      source: orderIntervals.length ? 'monitoring_order' : 'ward_default',
      lastRecordedAt: last,
      dueAt,
      status,
      minutesOverdue: Math.max(0, Math.round(minutesLate)),
    });
  }
  return items.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
}

/**
 * Vitals due / overdue / upcoming (next hour) for patients the nurse has full access to, optionally for one ward.
 */
export async function getDueVitals(hospitalId: string, userId: string, wardId?: string, now: Date = new Date()) {
  const items = await computeVitalsSchedule(hospitalId, now, wardId);
  const visible: VitalsDueItem[] = [];
  for (const item of items) {
    const access = await evaluateNurseAccess(hospitalId, userId, { encounterId: item.encounterId });
    if (access.allowed) visible.push(item);
  }
  return visible;
}

/** Overdue vitals across the hospital (scheduled job: vitals overdue → nurse). */
export async function listVitalsOverdue(
  hospitalId: string,
  now: Date = new Date(),
): Promise<Array<{ encounterId: string; patientId: string; dueAt: Date; wardId: string | null }>> {
  const items = await computeVitalsSchedule(hospitalId, now);
  return items
    .filter((i) => i.status === 'overdue')
    .map((i) => ({ encounterId: i.encounterId, patientId: i.patientId, dueAt: i.dueAt, wardId: i.wardId }));
}
