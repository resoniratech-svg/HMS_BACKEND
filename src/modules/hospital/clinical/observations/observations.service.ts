import { prisma } from '../../../../db/prisma';
import { randomUUID } from 'crypto';
import { CreateObservationSetInput, CorrectObservationInput } from './observations.schemas';
import { scoreEwsItems, getEwsTable, isOutOfNormalRange, ageInYears, DEFAULT_EWS_TABLE, EwsTable } from './ews';
import { alertOnAbnormalVitals } from '../../nurse/common/vitalsAlerts';

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * Calculates the early-warning score from vital readings (NEWS2 default table, or the hospital table given).
 */
export function calculateEws(
  items: Array<{ obsType: string; valueNum?: number | null; valueText?: string | null }>,
  table: EwsTable = DEFAULT_EWS_TABLE,
): number | null {
  return scoreEwsItems(items, table)?.score ?? null;
}

/**
 * Checks whether an observation reading is outside the normal range (same rule as the nurse portal).
 */
export function isReadingAbnormal(obsType: string, valueNum?: number | null, _valueText?: string | null): boolean {
  return isOutOfNormalRange(obsType, valueNum);
}

/**
 * Serializes observation record BigInt fields for JSON.
 */
export function serializeObservation(obs: any) {
  return {
    ...obs,
    id: obs.id ? String(obs.id) : undefined,
    correctedById: obs.correctedById ? String(obs.correctedById) : null,
    valueNum: obs.valueNum !== null && obs.valueNum !== undefined ? Number(obs.valueNum) : null,
  };
}

/**
 * Recomputes the early-warning score of a set from its valid readings after a correction. The previous score row
 * is kept as 'corrected' and the new one points to it (correctedById = previous). PEWS sets are not recomputed:
 * their components are not stored as readings.
 */
export async function recomputeSetEws(tx: Tx, hospitalId: string, setId: string, userId: string, userRole: string) {
  const rows = await tx.observation.findMany({ where: { hospitalId, setId, status: 'valid' } });
  const ewsRow = rows.find((r) => r.obsType === 'ews');
  if (!ewsRow || ewsRow.subType === 'pews') return null;

  const table = await getEwsTable(hospitalId);
  const result = scoreEwsItems(
    rows.filter((r) => r.obsType !== 'ews').map((r) => ({
      obsType: r.obsType,
      valueNum: r.valueNum !== null ? Number(r.valueNum) : null,
      valueText: r.valueText,
    })),
    table,
  );
  if (!result) return null;
  if (ewsRow.valueNum !== null && Number(ewsRow.valueNum) === result.score) {
    return { score: result.score, riskLevel: result.riskLevel, changed: false };
  }

  await tx.observation.update({ where: { id: ewsRow.id }, data: { status: 'corrected' } });
  await tx.observation.create({
    data: {
      hospitalId,
      patientId: ewsRow.patientId,
      encounterId: ewsRow.encounterId,
      setId,
      obsType: 'ews',
      subType: ewsRow.subType,
      valueNum: result.score,
      valueText: `${result.score} ${result.riskLevel}`,
      unit: 'points',
      note: 'Recalculated after correction',
      abnormal: isOutOfNormalRange('ews', result.score),
      downtimeEntry: ewsRow.downtimeEntry,
      recordedAt: ewsRow.recordedAt,
      recordedBy: userId,
      recordedRole: userRole,
      status: 'valid',
      correctedById: ewsRow.id,
    },
  });
  return { score: result.score, riskLevel: result.riskLevel, changed: true };
}

/**
 * Create a set of observations and evaluate escalation triggers.
 */
export async function createObservationSet(
  hospitalId: string,
  userId: string,
  userRole: string,
  input: CreateObservationSetInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId, patientId: input.patientId },
    include: { patient: { select: { dob: true } } },
  });
  if (!encounter) {
    throw Object.assign(new Error('Encounter not found for this patient'), { status: 404, code: 'NOT_FOUND' });
  }

  const setId = input.setId ?? randomUUID();
  const recordedAt = input.recordedAt ? new Date(input.recordedAt) : new Date();

  const items = [...input.items];

  // 1. Auto-compute BMI if height (cm) & weight (kg) provided
  const heightItem = items.find((i) => i.obsType === 'height');
  const weightItem = items.find((i) => i.obsType === 'weight');
  const hasBmi = items.some((i) => i.obsType === 'bmi');

  if (heightItem?.valueNum && weightItem?.valueNum && !hasBmi) {
    const heightM = heightItem.valueNum / 100;
    const bmiVal = Number((weightItem.valueNum / (heightM * heightM)).toFixed(1));
    items.push({
      obsType: 'bmi',
      valueNum: bmiVal,
      valueText: String(bmiVal),
      unit: 'kg/m²',
    });
  }

  // 2. Auto-compute EWS (hospital scoring table) if vitals present and EWS not provided; never for children
  const paediatric = !!encounter.patient.dob && ageInYears(new Date(encounter.patient.dob), recordedAt) < 16;
  const ews = paediatric ? null : scoreEwsItems(items, await getEwsTable(hospitalId));
  const hasEws = items.some((i) => i.obsType === 'ews');
  if (!hasEws && ews) {
    items.push({
      obsType: 'ews',
      valueNum: ews.score,
      valueText: String(ews.score),
      unit: 'points',
    });
  }

  // 3. Insert observations in database
  const createdObservations = await prisma.$transaction(async (tx) => {
    const records = [];
    for (const item of items) {
      const obs = await tx.observation.create({
        data: {
          hospitalId,
          patientId: input.patientId,
          encounterId: input.encounterId,
          setId,
          obsType: item.obsType,
          valueNum: item.valueNum !== undefined && item.valueNum !== null ? item.valueNum : null,
          valueText: item.valueText || (item.valueNum !== undefined && item.valueNum !== null ? String(item.valueNum) : null),
          unit: item.unit ?? null,
          note: item.notes ?? null,
          abnormal: isOutOfNormalRange(item.obsType, item.valueNum),
          recordedAt,
          recordedBy: userId,
          recordedRole: userRole,
          status: 'valid',
        },
      });
      records.push(obs);
    }
    return records;
  });

  // 4. Escalation: thresholds or medium / high early-warning risk → one alert through the escalation chain
  const { alertId } = await alertOnAbnormalVitals(
    hospitalId,
    input.encounterId,
    items.map((i) => ({ obsType: i.obsType, valueNum: i.valueNum ?? null })),
    {
      source: 'observation',
      sourceId: setId,
      ews: ews ? { score: ews.score, riskLevel: ews.riskLevel, system: ews.system } : null,
      paediatric,
    },
  );
  const triggeredAlert = alertId ? await prisma.alert.findUnique({ where: { id: alertId } }) : null;

  return {
    setId,
    recordedAt,
    ewsScore: ews?.score ?? null,
    ewsRisk: ews?.riskLevel ?? null,
    observations: createdObservations.map(serializeObservation),
    alert: triggeredAlert,
  };
}

/**
 * Correct an existing observation (PART T4.1, T8): the original stays as 'corrected', the replacement points to it.
 */
export async function correctObservation(
  hospitalId: string,
  observationId: string,
  userId: string,
  userRole: string,
  input: CorrectObservationInput,
) {
  if (!/^\d+$/.test(String(observationId))) {
    throw new Error('OBSERVATION_NOT_FOUND');
  }
  const idBigInt = BigInt(observationId);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.observation.findFirst({
      where: { id: idBigInt, hospitalId },
    });

    if (!existing) {
      throw new Error('OBSERVATION_NOT_FOUND');
    }

    // Conditional update: a concurrent second correction of the same reading finds it no longer valid
    const claimed = await tx.observation.updateMany({
      where: { id: idBigInt, hospitalId, status: 'valid' },
      data: { status: 'corrected' },
    });
    if (claimed.count === 0) {
      throw new Error('OBSERVATION_ALREADY_CORRECTED');
    }

    const valueNum = input.valueNum !== undefined && input.valueNum !== null ? input.valueNum : existing.valueNum !== null ? Number(existing.valueNum) : null;

    // Insert corrected observation referencing the original
    const replacement = await tx.observation.create({
      data: {
        hospitalId,
        patientId: existing.patientId,
        encounterId: existing.encounterId,
        setId: existing.setId,
        obsType: existing.obsType,
        subType: existing.subType,
        valueNum,
        valueText: input.valueText || (input.valueNum !== undefined && input.valueNum !== null ? String(input.valueNum) : existing.valueText),
        unit: input.unit ?? existing.unit,
        note: `Correction: ${input.correctionReason}`.slice(0, 200),
        abnormal: isOutOfNormalRange(existing.obsType, valueNum),
        downtimeEntry: existing.downtimeEntry,
        recordedAt: existing.recordedAt,
        recordedBy: userId,
        recordedRole: userRole,
        status: 'valid',
        correctedById: existing.id,
      },
    });

    if (existing.setId && existing.obsType !== 'ews') {
      await recomputeSetEws(tx, hospitalId, existing.setId, userId, userRole);
    }

    return serializeObservation(replacement);
  });
}

/**
 * Query observations with filters
 */
export async function listObservations(
  hospitalId: string,
  filters: {
    patientId?: string;
    encounterId?: string;
    setId?: string;
    obsType?: string;
    status?: string;
    from?: Date;
    to?: Date;
    limit?: number;
  },
) {
  const where: any = { hospitalId };

  if (filters.patientId) where.patientId = filters.patientId;
  if (filters.encounterId) where.encounterId = filters.encounterId;
  if (filters.setId) where.setId = filters.setId;
  if (filters.obsType) where.obsType = filters.obsType;
  if (filters.status) where.status = filters.status;
  else where.status = 'valid';

  if (filters.from || filters.to) {
    where.recordedAt = {};
    if (filters.from) where.recordedAt.gte = filters.from;
    if (filters.to) where.recordedAt.lte = filters.to;
  }

  const results = await prisma.observation.findMany({
    where,
    orderBy: { recordedAt: 'desc' },
    take: filters.limit ?? 100,
  });

  return results.map(serializeObservation);
}
