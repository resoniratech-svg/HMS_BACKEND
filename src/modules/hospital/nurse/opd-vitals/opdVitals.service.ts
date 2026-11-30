import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { toDateOnly, addDays } from '../../../../utils/dates';
import { recordVitalsSet } from '../vitals/vitals.service';
import { isOpdVitalsRequired } from '../common/clinicalSettings';
import { isOutOfNormalRange, ageInYears } from '../../clinical/observations/ews';
import { RecordOpdVitalsInput } from './opdVitals.schemas';

const IST_OFFSET_MS = 330 * 60000;

// Queue positions before the doctor: only these move forward to vitals_done (PART Module 17)
const BEFORE_VITALS = ['booked', 'arrived', 'waiting'];
const QUEUE_FILTERS: Record<string, string[] | null> = {
  open: ['arrived', 'waiting'],
  pending: ['arrived', 'waiting'],
  arrived: ['arrived'],
  waiting: ['waiting'],
  done: ['vitals_done'],
  all: null,
};

/** IST calendar day [start, end) as UTC instants; `date` is YYYY-MM-DD (default today IST). */
function istDayBounds(date?: string): { start: Date; end: Date } {
  const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : toDateOnly(new Date());
  const start = new Date(day.getTime() - IST_OFFSET_MS);
  return { start, end: addDays(start, 1) };
}

export async function getOpdVitalsQueue(
  hospitalId: string,
  filter: {
    departmentId?: string;
    doctorId?: string;
    status?: string;
    date?: string;
  },
) {
  const { start, end } = istDayBounds(filter.date);
  const queueStatuses = QUEUE_FILTERS[filter.status ?? 'open'] ?? null;

  const where: any = {
    hospitalId,
    encounterType: 'opd',
    status: { notIn: ['cancelled', 'merged'] },
    // A visit belongs to the day it is booked for, or the day the patient arrived (walk-ins)
    OR: [
      { scheduledAt: { gte: start, lt: end } },
      { arrivedAt: { gte: start, lt: end } },
      { scheduledAt: null, arrivedAt: null, createdAt: { gte: start, lt: end } },
    ],
  };
  if (queueStatuses) where.queueStatus = { in: queueStatuses };
  if (filter.departmentId) where.departmentId = filter.departmentId;
  if (filter.doctorId) where.doctorUserId = filter.doctorId;

  const encounters = await prisma.encounter.findMany({
    where,
    include: {
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
          mobile: true,
          flags: true,
        },
      },
      doctorUser: {
        select: {
          id: true,
          name: true,
        },
      },
      department: {
        select: {
          id: true,
          name: true,
          code: true,
          specialityCode: true,
          vitalsRequired: true,
        },
      },
      observations: {
        where: { status: 'valid' },
        orderBy: { recordedAt: 'desc' },
        take: 20,
        select: {
          id: true,
          obsType: true,
          valueNum: true,
          valueText: true,
          unit: true,
          abnormal: true,
          recordedAt: true,
        },
      },
    },
    orderBy: [{ tokenNo: 'asc' }, { arrivedAt: 'asc' }, { createdAt: 'asc' }],
  });

  const requiredCache = new Map<string, boolean>();
  const result = [];
  for (const enc of encounters) {
    const deptKey = enc.department?.id ?? 'none';
    if (!requiredCache.has(deptKey)) requiredCache.set(deptKey, await isOpdVitalsRequired(hospitalId, enc.department));

    // Latest value per reading type
    const latestVitals: Record<string, any> = {};
    for (const obs of enc.observations) {
      if (latestVitals[obs.obsType]) continue;
      latestVitals[obs.obsType] = {
        valueNum: obs.valueNum !== null ? Number(obs.valueNum) : null,
        valueText: obs.valueText,
        unit: obs.unit,
        abnormal: obs.abnormal,
      };
    }
    const redFlags = Object.entries(latestVitals)
      .filter(([, v]) => v.abnormal)
      .map(([type, v]) => `${type} ${v.valueNum ?? v.valueText}`);

    result.push({
      tokenNo: enc.tokenNo,
      encounterId: enc.id,
      encounterNo: enc.encounterNo,
      status: enc.status,
      queueStatus: enc.queueStatus,
      scheduledAt: enc.scheduledAt,
      arrivedAt: enc.arrivedAt,
      patient: {
        ...enc.patient,
        age: enc.patient.dob ? ageInYears(new Date(enc.patient.dob)) : null,
      },
      doctor: enc.doctorUser ? enc.doctorUser.name : 'Unassigned',
      department: enc.department ? enc.department.name : 'General OPD',
      vitalsRequired: requiredCache.get(deptKey)!,
      vitalsDone: enc.queueStatus === 'vitals_done' || enc.observations.length > 0,
      vitalsDoneAt: enc.observations[0]?.recordedAt || null,
      latestVitals,
      redFlags,
    });
  }
  return result;
}

export async function recordOpdVitals(
  hospitalId: string,
  encounterId: string,
  userId: string,
  userRole: string,
  input: RecordOpdVitalsInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId, encounterType: 'opd' },
    include: { patient: true },
  });
  if (!encounter) {
    throw Object.assign(new Error('OPD visit not found'), { status: 404, code: 'NOT_FOUND' });
  }
  if (['cancelled', 'no_show'].includes(encounter.queueStatus ?? '') || ['cancelled', 'closed', 'merged'].includes(encounter.status)) {
    throw Object.assign(new Error(`OPD visit is ${encounter.queueStatus ?? encounter.status}`), {
      status: 409,
      code: 'VISIT_NOT_ACTIVE',
    });
  }

  // Call the robust vitals service (scores, flags, alerts)
  const vitalsResult = await recordVitalsSet(hospitalId, encounterId, userId, userRole, {
    ...input,
    recordedAt: new Date().toISOString(),
  });

  // The patient moves to the doctor's queue as ready; a patient already with the doctor or seen stays there
  const advanced = await prisma.encounter.updateMany({
    where: {
      id: encounter.id,
      OR: [{ queueStatus: null }, { queueStatus: { in: BEFORE_VITALS } }],
    },
    data: { queueStatus: 'vitals_done' },
  });
  const after = await prisma.encounter.findUniqueOrThrow({ where: { id: encounter.id }, select: { queueStatus: true } });

  const redFlags = vitalsResult.observations
    .filter((o) => isOutOfNormalRange(o.obsType, o.valueNum))
    .map((o) => `${o.obsType} ${o.valueNum ?? o.valueText}`);

  await audit({
    userId,
    hospitalId,
    action: 'nurse.opd_vitals.recorded',
    module: 'nurse',
    entityId: encounter.id,
    newValues: {
      encounterId: encounter.id,
      patientNo: encounter.patient.patientNo,
      vitalsDone: true,
      queueStatus: after.queueStatus,
      queueAdvanced: advanced.count > 0,
      redFlags,
    },
  });

  return {
    success: true,
    encounterId: encounter.id,
    patientNo: encounter.patient.patientNo,
    patientName: encounter.patient.fullName,
    vitalsDone: true,
    queueStatus: after.queueStatus,
    queueAdvanced: advanced.count > 0,
    redFlags,
    status: encounter.status,
    vitals: vitalsResult,
  };
}
