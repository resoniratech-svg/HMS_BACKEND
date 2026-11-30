import { prisma } from '../../../../db/prisma';
import { toDateOnly, addDays } from '../../../../utils/dates';
import { getEscalationSettings } from '../../clinical/escalation/escalation.service';
import { getVitalsScheduleSettings } from '../common/clinicalSettings';

/**
 * Nurse reports (Module 23): GET /reports/:report?ward=&from=&to=&format=json|csv|pdf.
 * Each report returns { columns, rows, totals } for the IST date range [from, to] (default: today) and,
 * when `ward` is given, only the patients / records of that ward.
 */

export const NURSE_REPORTS = [
  'census',
  'dose-timeliness',
  'vitals-compliance',
  'escalations',
  'handover-rate',
  'tasks',
  'falls',
  'pressure-sores',
  'incidents',
  'devices-due',
  'io',
  'icu',
  'indents',
  'controlled-drugs',
] as const;
export type NurseReportName = (typeof NURSE_REPORTS)[number];

export interface ReportColumn {
  key: string;
  label: string;
}

export interface NurseReportResult {
  report: NurseReportName;
  title: string;
  ward: { id: string; name: string } | null;
  from: string;
  to: string;
  generatedAt: string;
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
  totals: Record<string, number | string | null>;
}

const IST_OFFSET_MS = 330 * 60000;
const MINUTE = 60000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VITAL_TYPES = ['temp', 'pulse', 'bp_sys', 'bp_dia', 'rr', 'spo2'];

function httpError(status: number, code: string, message: string) {
  return Object.assign(new Error(message), { status, code });
}

const istDateStr = (d: Date) => toDateOnly(d).toISOString().slice(0, 10);
/** IST midnight of a YYYY-MM-DD date, as an instant */
const istStart = (ymd: string) => new Date(new Date(`${ymd}T00:00:00Z`).getTime() - IST_OFFSET_MS);
const minutesBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / MINUTE);
const pct = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 1000) / 10 : null);
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

interface Scope {
  hospitalId: string;
  start: Date;
  end: Date; // exclusive
  ward: { id: string; name: string } | null;
  bedIds: string[] | null; // null = all wards
  encounterIds: string[] | null; // encounters with a bed in the ward during the range; null = all
}

async function wardBedIds(hospitalId: string, wardId: string): Promise<string[]> {
  const rooms = await prisma.location.findMany({ where: { hospitalId, parentId: wardId, locationType: 'room' }, select: { id: true } });
  const beds = await prisma.location.findMany({
    where: { hospitalId, locationType: 'bed', parentId: { in: [wardId, ...rooms.map((r) => r.id)] } },
    select: { id: true },
  });
  return beds.map((b) => b.id);
}

async function buildScope(hospitalId: string, q: { ward?: string; from?: string; to?: string }): Promise<Scope> {
  const today = istDateStr(new Date());
  const from = q.from || today;
  const to = q.to || from;
  if (!DATE_RE.test(from) || !DATE_RE.test(to) || Number.isNaN(istStart(from).getTime()) || Number.isNaN(istStart(to).getTime())) {
    throw httpError(400, 'VALIDATION_ERROR', 'from and to must be dates (YYYY-MM-DD)');
  }
  if (to < from) throw httpError(400, 'VALIDATION_ERROR', 'to must not be before from');
  const start = istStart(from);
  const end = addDays(istStart(to), 1);

  if (!q.ward) return { hospitalId, start, end, ward: null, bedIds: null, encounterIds: null };

  const ward = await prisma.location.findFirst({ where: { id: q.ward, hospitalId, locationType: 'ward' }, select: { id: true, name: true } });
  if (!ward) throw httpError(404, 'NOT_FOUND', 'Ward not found');
  const bedIds = await wardBedIds(hospitalId, ward.id);
  const stays = await prisma.encounterLocation.findMany({
    where: {
      hospitalId,
      bedId: { in: bedIds },
      reservedAt: { lt: end },
      OR: [{ releasedAt: null }, { releasedAt: { gte: start } }],
    },
    select: { encounterId: true },
  });
  return { hospitalId, start, end, ward, bedIds, encounterIds: [...new Set(stays.map((s) => s.encounterId))] };
}

const inScope = (scope: Scope) => (scope.encounterIds ? { encounterId: { in: scope.encounterIds } } : {});

async function patientsById(hospitalId: string, ids: (string | null | undefined)[]) {
  const unique = [...new Set(ids.filter(Boolean) as string[])];
  const rows = unique.length
    ? await prisma.patient.findMany({ where: { hospitalId, id: { in: unique } }, select: { id: true, patientNo: true, fullName: true } })
    : [];
  return new Map(rows.map((p) => [p.id, p]));
}

type Builder = (scope: Scope) => Promise<Pick<NurseReportResult, 'title' | 'columns' | 'rows' | 'totals'>>;

const census: Builder = async (scope) => {
  const beds = await prisma.location.findMany({
    where: { hospitalId: scope.hospitalId, locationType: 'bed', status: 'active', ...(scope.bedIds ? { id: { in: scope.bedIds } } : {}) },
    orderBy: { code: 'asc' },
  });
  const encounters = await prisma.encounter.findMany({
    where: { hospitalId: scope.hospitalId, currentBedId: { in: beds.map((b) => b.id) }, status: { in: ['admitted', 'open', 'discharge_advised'] } },
    include: { patient: { select: { patientNo: true, fullName: true } } },
  });
  const byBed = new Map(encounters.map((e) => [e.currentBedId, e]));
  const count = (s: string) => beds.filter((b) => b.bedStatus === s).length;
  return {
    title: 'Ward census',
    columns: [
      { key: 'bed', label: 'Bed' },
      { key: 'status', label: 'Status' },
      { key: 'patientNo', label: 'UHID' },
      { key: 'patient', label: 'Patient' },
      { key: 'encounterNo', label: 'Encounter' },
      { key: 'admittedAt', label: 'Admitted' },
    ],
    rows: beds.map((b) => {
      const e = byBed.get(b.id);
      return {
        bed: b.code,
        status: b.bedStatus,
        patientNo: e?.patient.patientNo ?? null,
        patient: e?.patient.fullName ?? null,
        encounterNo: e?.encounterNo ?? null,
        admittedAt: iso(e?.admittedAt),
      };
    }),
    totals: {
      beds: beds.length,
      occupied: count('occupied'),
      available: count('available'),
      reserved: count('reserved'),
      cleaning: count('cleaning'),
      blocked: count('blocked'),
      occupancyPct: pct(count('occupied'), beds.length),
    },
  };
};

const doseTimeliness: Builder = async (scope) => {
  const windowMin = (await getEscalationSettings(scope.hospitalId)).windows.dose_overdue;
  const now = new Date();
  const doses = await prisma.medicationAdministration.findMany({
    where: { hospitalId: scope.hospitalId, kind: 'scheduled', dueAt: { gte: scope.start, lt: scope.end }, ...inScope(scope) },
    include: { medicationOrder: { select: { name: true } } },
    orderBy: { dueAt: 'asc' },
  });
  const patients = await patientsById(scope.hospitalId, doses.map((d) => d.patientId));
  const t = { onTime: 0, late: 0, missed: 0, pending: 0, notGiven: 0, held: 0, refused: 0, cancelled: 0 };
  const rows = doses.map((d) => {
    const delay = d.givenAt && d.dueAt ? minutesBetween(d.dueAt, d.givenAt) : null;
    let category: string;
    if (d.status === 'given' || d.status === 'late') category = d.status === 'late' || (delay ?? 0) > windowMin ? 'late' : 'on_time';
    else if (d.status === 'due') category = d.dueAt && d.dueAt.getTime() + windowMin * MINUTE < now.getTime() ? 'missed' : 'pending';
    else category = d.status;
    if (category === 'on_time') t.onTime++;
    else if (category === 'late') t.late++;
    else if (category === 'missed') t.missed++;
    else if (category === 'pending') t.pending++;
    else if (category === 'not_given') t.notGiven++;
    else if (category === 'held') t.held++;
    else if (category === 'refused') t.refused++;
    else if (category === 'cancelled') t.cancelled++;
    const p = patients.get(d.patientId);
    return {
      patientNo: p?.patientNo ?? null,
      patient: p?.fullName ?? null,
      medicine: d.medicationOrder?.name ?? null,
      dueAt: iso(d.dueAt),
      givenAt: iso(d.givenAt),
      delayMinutes: delay,
      status: d.status,
      category,
    };
  });
  return {
    title: 'Dose timeliness',
    columns: [
      { key: 'patientNo', label: 'UHID' },
      { key: 'patient', label: 'Patient' },
      { key: 'medicine', label: 'Medicine' },
      { key: 'dueAt', label: 'Due' },
      { key: 'givenAt', label: 'Given' },
      { key: 'delayMinutes', label: 'Delay (min)' },
      { key: 'category', label: 'Result' },
    ],
    rows,
    totals: {
      scheduled: doses.length - t.cancelled,
      ...t,
      overdueWindowMinutes: windowMin,
      onTimePct: pct(t.onTime, t.onTime + t.late + t.missed),
    },
  };
};

const vitalsCompliance: Builder = async (scope) => {
  const settings = await getVitalsScheduleSettings(scope.hospitalId);
  const encounters = await prisma.encounter.findMany({
    where: {
      hospitalId: scope.hospitalId,
      encounterType: { in: ['ipd', 'emergency', 'daycare'] },
      ...(scope.encounterIds ? { id: { in: scope.encounterIds } } : { admittedAt: { lt: scope.end }, OR: [{ dischargedAt: null }, { dischargedAt: { gte: scope.start } }] }),
    },
    include: { patient: { select: { patientNo: true, fullName: true } }, currentBed: { select: { code: true, attributes: true } } },
  });
  const now = new Date();
  let setsTotal = 0;
  let expectedTotal = 0;
  const rows = [];
  for (const e of encounters) {
    const obs = await prisma.observation.findMany({
      where: { hospitalId: scope.hospitalId, encounterId: e.id, status: 'valid', obsType: { in: VITAL_TYPES }, recordedAt: { gte: scope.start, lt: scope.end } },
      select: { setId: true, recordedAt: true },
    });
    const sets = new Set(obs.map((o) => o.setId ?? o.recordedAt.toISOString().slice(0, 16))).size;
    const bedType = String((e.currentBed?.attributes as any)?.bed_type_code ?? 'default');
    const interval = settings.intervalHours[bedType] ?? settings.intervalHours.default;
    const from = Math.max(scope.start.getTime(), (e.admittedAt ?? e.createdAt).getTime());
    const to = Math.min(scope.end.getTime(), now.getTime(), (e.dischargedAt ?? now).getTime());
    const expected = to > from ? Math.max(1, Math.floor((to - from) / (interval * 3600000))) : 0;
    setsTotal += sets;
    expectedTotal += expected;
    rows.push({
      patientNo: e.patient.patientNo,
      patient: e.patient.fullName,
      bed: e.currentBed?.code ?? null,
      intervalHours: interval,
      setsRecorded: sets,
      setsExpected: expected,
      compliancePct: expected ? Math.min(100, pct(sets, expected) ?? 0) : null,
    });
  }
  return {
    title: 'Vitals compliance',
    columns: [
      { key: 'patientNo', label: 'UHID' },
      { key: 'patient', label: 'Patient' },
      { key: 'bed', label: 'Bed' },
      { key: 'intervalHours', label: 'Interval (h)' },
      { key: 'setsRecorded', label: 'Sets recorded' },
      { key: 'setsExpected', label: 'Sets expected' },
      { key: 'compliancePct', label: 'Compliance %' },
    ],
    rows,
    totals: { patients: encounters.length, setsRecorded: setsTotal, setsExpected: expectedTotal, compliancePct: expectedTotal ? Math.min(100, pct(setsTotal, expectedTotal) ?? 0) : null },
  };
};

const escalations: Builder = async (scope) => {
  const alerts = await prisma.alert.findMany({
    where: { hospitalId: scope.hospitalId, createdAt: { gte: scope.start, lt: scope.end }, ...inScope(scope) },
    orderBy: { createdAt: 'asc' },
  });
  const byType: Record<string, number> = {};
  let acknowledged = 0;
  let escalated = 0;
  let ackMinutes = 0;
  const rows = alerts.map((a) => {
    const steps = Array.isArray(a.escalations) ? (a.escalations as any[]).length : 0;
    const wasEscalated = a.status === 'escalated' || steps > 1;
    if (wasEscalated) escalated++;
    const minutesToAck = a.acknowledgedAt ? minutesBetween(a.createdAt, a.acknowledgedAt) : null;
    if (minutesToAck !== null) {
      acknowledged++;
      ackMinutes += minutesToAck;
    }
    byType[a.alertType] = (byType[a.alertType] ?? 0) + 1;
    return {
      createdAt: iso(a.createdAt),
      alertType: a.alertType,
      level: a.level,
      status: a.status,
      currentRole: a.toRoleCode,
      escalationSteps: Math.max(0, steps - 1),
      acknowledgedAt: iso(a.acknowledgedAt),
      minutesToAck,
    };
  });
  return {
    title: 'Alerts and escalations',
    columns: [
      { key: 'createdAt', label: 'Raised' },
      { key: 'alertType', label: 'Type' },
      { key: 'level', label: 'Level' },
      { key: 'status', label: 'Status' },
      { key: 'currentRole', label: 'With' },
      { key: 'escalationSteps', label: 'Escalations' },
      { key: 'minutesToAck', label: 'Minutes to ack' },
    ],
    rows,
    totals: {
      alerts: alerts.length,
      acknowledged,
      escalated,
      open: alerts.filter((a) => a.status === 'open' || a.status === 'escalated').length,
      critical: alerts.filter((a) => a.level >= 3).length,
      avgMinutesToAck: acknowledged ? Math.round(ackMinutes / acknowledged) : null,
      ...Object.fromEntries(Object.entries(byType).map(([k, v]) => [`type_${k}`, v])),
    },
  };
};

const handoverRate: Builder = async (scope) => {
  const handovers = await prisma.handover.findMany({
    where: {
      hospitalId: scope.hospitalId,
      scope: { in: ['nurse_shift', 'transfer'] },
      createdAt: { gte: scope.start, lt: scope.end },
      ...(scope.ward ? { OR: [{ wardIds: { has: scope.ward.id } }, { encounterId: { in: scope.encounterIds ?? [] } }] } : {}),
    },
    include: { fromUser: { select: { name: true } }, toUser: { select: { name: true } } },
    orderBy: { createdAt: 'asc' },
  });
  let acknowledged = 0;
  let onTime = 0;
  const now = new Date();
  const rows = handovers.map((h) => {
    const ack = h.status === 'acknowledged' && h.acknowledgedAt;
    const inTime = Boolean(ack && (!h.ackDueAt || h.acknowledgedAt! <= h.ackDueAt));
    if (ack) acknowledged++;
    if (inTime) onTime++;
    return {
      createdAt: iso(h.createdAt),
      shift: h.shiftName,
      scope: h.scope,
      from: h.fromUser.name,
      to: h.toUser?.name ?? null,
      status: h.status,
      ackDueAt: iso(h.ackDueAt),
      acknowledgedAt: iso(h.acknowledgedAt),
      onTime: ack ? inTime : null,
    };
  });
  return {
    title: 'Handover acknowledgement',
    columns: [
      { key: 'createdAt', label: 'Submitted' },
      { key: 'shift', label: 'Shift' },
      { key: 'from', label: 'From' },
      { key: 'to', label: 'To' },
      { key: 'status', label: 'Status' },
      { key: 'acknowledgedAt', label: 'Acknowledged' },
      { key: 'onTime', label: 'On time' },
    ],
    rows,
    totals: {
      handovers: handovers.length,
      acknowledged,
      onTime,
      overdue: handovers.filter((h) => h.status !== 'acknowledged' && h.ackDueAt && h.ackDueAt < now).length,
      ackRatePct: pct(acknowledged, handovers.length),
      onTimePct: pct(onTime, handovers.length),
    },
  };
};

const tasks: Builder = async (scope) => {
  const list = await prisma.task.findMany({
    where: { hospitalId: scope.hospitalId, taskType: { in: ['nursing', 'sample_collection'] }, dueAt: { gte: scope.start, lt: scope.end }, ...inScope(scope) },
    include: { assignedUser: { select: { name: true } } },
    orderBy: { dueAt: 'asc' },
  });
  const now = new Date();
  const byStatus: Record<string, number> = {};
  for (const t of list) byStatus[t.status] = (byStatus[t.status] ?? 0) + 1;
  return {
    title: 'Nursing tasks',
    columns: [
      { key: 'taskNo', label: 'Task' },
      { key: 'title', label: 'Title' },
      { key: 'dueAt', label: 'Due' },
      { key: 'status', label: 'Status' },
      { key: 'assignedTo', label: 'Nurse' },
      { key: 'carriedOver', label: 'Carried over' },
      { key: 'notDoneReason', label: 'Not-done reason' },
    ],
    rows: list.map((t) => ({
      taskNo: t.taskNo,
      title: t.title,
      dueAt: iso(t.dueAt),
      status: t.status,
      assignedTo: t.assignedUser?.name ?? null,
      carriedOver: t.carriedOverCount,
      notDoneReason: t.notDoneReason,
    })),
    totals: {
      tasks: list.length,
      done: (byStatus.done ?? 0) + (byStatus.verified ?? 0) + (byStatus.closed ?? 0),
      open: (byStatus.pending ?? 0) + (byStatus.in_progress ?? 0) + (byStatus.reopened ?? 0),
      overdueOpen: list.filter((t) => ['pending', 'in_progress', 'reopened'].includes(t.status) && t.dueAt && t.dueAt < now).length,
      carriedOver: list.filter((t) => t.carriedOverCount > 0).length,
      cancelled: byStatus.cancelled ?? 0,
    },
  };
};

async function incidentRows(scope: Scope, types: string[] | null) {
  const list = await prisma.incident.findMany({
    where: {
      hospitalId: scope.hospitalId,
      occurredAt: { gte: scope.start, lt: scope.end },
      ...(types ? { incidentType: { in: types } } : {}),
      ...(scope.ward ? { OR: [{ locationId: { in: [scope.ward.id, ...(scope.bedIds ?? [])] } }, { encounterId: { in: scope.encounterIds ?? [] } }] } : {}),
    },
    orderBy: { occurredAt: 'asc' },
  });
  const patients = await patientsById(scope.hospitalId, list.map((i) => i.patientId));
  return {
    list,
    rows: list.map((i) => ({
      incidentNo: i.incidentNo,
      occurredAt: iso(i.occurredAt),
      type: i.incidentType,
      harm: i.harmLevel,
      status: i.status,
      patientNo: i.patientId ? (patients.get(i.patientId)?.patientNo ?? null) : null,
    })),
  };
}

const countBy = <T>(list: T[], key: (x: T) => string, prefix: string) => {
  const out: Record<string, number> = {};
  for (const x of list) out[`${prefix}${key(x)}`] = (out[`${prefix}${key(x)}`] ?? 0) + 1;
  return out;
};

const INCIDENT_COLUMNS: ReportColumn[] = [
  { key: 'incidentNo', label: 'Incident' },
  { key: 'occurredAt', label: 'Occurred' },
  { key: 'type', label: 'Type' },
  { key: 'harm', label: 'Harm' },
  { key: 'status', label: 'Status' },
  { key: 'patientNo', label: 'UHID' },
];

const falls: Builder = async (scope) => {
  const { list, rows } = await incidentRows(scope, ['fall']);
  return { title: 'Falls', columns: INCIDENT_COLUMNS, rows, totals: { falls: list.length, ...countBy(list, (i) => i.harmLevel, 'harm_') } };
};

const incidents: Builder = async (scope) => {
  const { list, rows } = await incidentRows(scope, null);
  return {
    title: 'Incidents',
    columns: INCIDENT_COLUMNS,
    rows,
    totals: {
      incidents: list.length,
      open: list.filter((i) => i.status !== 'closed').length,
      ...countBy(list, (i) => i.incidentType, 'type_'),
      ...countBy(list, (i) => i.harmLevel, 'harm_'),
    },
  };
};

const pressureSores: Builder = async (scope) => {
  const sores = await prisma.patientDevice.findMany({
    where: { hospitalId: scope.hospitalId, deviceType: 'pressure_sore', createdAt: { gte: scope.start, lt: scope.end }, ...inScope(scope) },
    orderBy: { createdAt: 'asc' },
  });
  const { list: reported } = await incidentRows(scope, ['pressure_sore']);
  const patients = await patientsById(scope.hospitalId, sores.map((s) => s.patientId));
  const stage = (s: { details: unknown }) => String((s.details as any)?.stage ?? 'unstaged');
  return {
    title: 'Pressure sores',
    columns: [
      { key: 'recordedAt', label: 'Recorded' },
      { key: 'patientNo', label: 'UHID' },
      { key: 'site', label: 'Site' },
      { key: 'stage', label: 'Stage' },
      { key: 'status', label: 'Status' },
    ],
    rows: sores.map((s) => ({
      recordedAt: iso(s.createdAt),
      patientNo: patients.get(s.patientId)?.patientNo ?? null,
      site: s.site,
      stage: stage(s),
      status: s.status,
    })),
    totals: { newSores: sores.length, incidentsReported: reported.length, ...countBy(sores, stage, 'stage_') },
  };
};

const devicesDue: Builder = async (scope) => {
  const now = new Date();
  const devices = await prisma.patientDevice.findMany({
    where: { hospitalId: scope.hospitalId, status: 'active', reviewDueAt: { lt: scope.end }, ...inScope(scope) },
    orderBy: { reviewDueAt: 'asc' },
  });
  const patients = await patientsById(scope.hospitalId, devices.map((d) => d.patientId));
  return {
    title: 'Lines, drains and wounds due',
    columns: [
      { key: 'patientNo', label: 'UHID' },
      { key: 'device', label: 'Device' },
      { key: 'site', label: 'Site' },
      { key: 'insertedAt', label: 'Inserted' },
      { key: 'reviewDueAt', label: 'Review due' },
      { key: 'overdue', label: 'Overdue' },
    ],
    rows: devices.map((d) => ({
      patientNo: patients.get(d.patientId)?.patientNo ?? null,
      device: d.deviceType,
      site: d.site,
      insertedAt: iso(d.insertedAt),
      reviewDueAt: iso(d.reviewDueAt),
      overdue: Boolean(d.reviewDueAt && d.reviewDueAt < now),
    })),
    totals: { due: devices.length, overdueNow: devices.filter((d) => d.reviewDueAt && d.reviewDueAt < now).length },
  };
};

const io: Builder = async (scope) => {
  const obs = await prisma.observation.findMany({
    where: { hospitalId: scope.hospitalId, status: 'valid', obsType: { in: ['intake', 'output'] }, recordedAt: { gte: scope.start, lt: scope.end }, ...inScope(scope) },
    select: { encounterId: true, patientId: true, obsType: true, valueNum: true },
  });
  const per = new Map<string, { patientId: string; intake: number; output: number }>();
  for (const o of obs) {
    const e = per.get(o.encounterId) ?? { patientId: o.patientId, intake: 0, output: 0 };
    const v = Number(o.valueNum ?? 0);
    if (o.obsType === 'intake') e.intake += v;
    else e.output += v;
    per.set(o.encounterId, e);
  }
  const patients = await patientsById(scope.hospitalId, [...per.values()].map((p) => p.patientId));
  const rows = [...per.values()].map((p) => ({
    patientNo: patients.get(p.patientId)?.patientNo ?? null,
    patient: patients.get(p.patientId)?.fullName ?? null,
    intakeMl: p.intake,
    outputMl: p.output,
    balanceMl: p.intake - p.output,
  }));
  const sum = (k: 'intakeMl' | 'outputMl' | 'balanceMl') => rows.reduce((s, r) => s + r[k], 0);
  return {
    title: 'Intake / output',
    columns: [
      { key: 'patientNo', label: 'UHID' },
      { key: 'patient', label: 'Patient' },
      { key: 'intakeMl', label: 'Intake (ml)' },
      { key: 'outputMl', label: 'Output (ml)' },
      { key: 'balanceMl', label: 'Balance (ml)' },
    ],
    rows,
    totals: { patients: rows.length, intakeMl: sum('intakeMl'), outputMl: sum('outputMl'), balanceMl: sum('balanceMl') },
  };
};

const icu: Builder = async (scope) => {
  let encounterIds = scope.encounterIds;
  if (!encounterIds) {
    // Without a ward filter: encounters in critical-care beds during the range
    const beds = (await prisma.location.findMany({ where: { hospitalId: scope.hospitalId, locationType: 'bed' }, select: { id: true, attributes: true } }))
      .filter((b) => ['icu', 'nicu'].includes(String((b.attributes as any)?.bed_type_code ?? '')));
    const stays = await prisma.encounterLocation.findMany({
      where: { hospitalId: scope.hospitalId, bedId: { in: beds.map((b) => b.id) }, reservedAt: { lt: scope.end }, OR: [{ releasedAt: null }, { releasedAt: { gte: scope.start } }] },
      select: { encounterId: true },
    });
    encounterIds = [...new Set(stays.map((s) => s.encounterId))];
  }
  const encounters = await prisma.encounter.findMany({
    where: { hospitalId: scope.hospitalId, id: { in: encounterIds } },
    include: { patient: { select: { patientNo: true, fullName: true } } },
  });
  const now = new Date();
  const hoursInRange = Math.max(1, Math.round((Math.min(scope.end.getTime(), now.getTime()) - scope.start.getTime()) / 3600000));
  const rows = [];
  let pctSum = 0;
  for (const e of encounters) {
    const obs = await prisma.observation.findMany({
      where: { hospitalId: scope.hospitalId, encounterId: e.id, status: 'valid', recordedAt: { gte: scope.start, lt: scope.end } },
      select: { obsType: true, recordedAt: true },
    });
    const hoursCharted = new Set(obs.map((o) => o.recordedAt.toISOString().slice(0, 13))).size;
    const infusionEvents = await prisma.medicationAdministration.count({
      where: { hospitalId: scope.hospitalId, encounterId: e.id, kind: 'infusion_event', createdAt: { gte: scope.start, lt: scope.end } },
    });
    const chartingPct = Math.min(100, pct(hoursCharted, hoursInRange) ?? 0);
    pctSum += chartingPct;
    rows.push({
      patientNo: e.patient.patientNo,
      patient: e.patient.fullName,
      observations: obs.length,
      hoursCharted,
      chartingPct,
      ventilatorReadings: obs.filter((o) => ['vent_mode', 'fio2', 'peep', 'vent_rate', 'tidal_volume'].includes(o.obsType)).length,
      infusionEvents,
    });
  }
  return {
    title: 'ICU / NICU charting',
    columns: [
      { key: 'patientNo', label: 'UHID' },
      { key: 'patient', label: 'Patient' },
      { key: 'observations', label: 'Observations' },
      { key: 'hoursCharted', label: 'Hours charted' },
      { key: 'chartingPct', label: 'Charting %' },
      { key: 'ventilatorReadings', label: 'Ventilator readings' },
      { key: 'infusionEvents', label: 'Infusion events' },
    ],
    rows,
    totals: { patients: rows.length, hoursInRange, avgChartingPct: rows.length ? Math.round((pctSum / rows.length) * 10) / 10 : null },
  };
};

const indents: Builder = async (scope) => {
  let locationIds: string[] | null = null;
  if (scope.ward) {
    const stores = await prisma.location.findMany({ where: { hospitalId: scope.hospitalId, parentId: scope.ward.id }, select: { id: true } });
    locationIds = [scope.ward.id, ...stores.map((s) => s.id)];
  }
  const docs = await prisma.stockDocument.findMany({
    where: {
      hospitalId: scope.hospitalId,
      docType: { in: ['requisition', 'return_to_store'] },
      createdAt: { gte: scope.start, lt: scope.end },
      ...(locationIds ? { fromLocationId: { in: locationIds } } : {}),
    },
    orderBy: { createdAt: 'asc' },
  });
  const priority = (d: { totals: unknown }) => String((d.totals as any)?.priority ?? 'routine');
  return {
    title: 'Indents and returns',
    columns: [
      { key: 'docNo', label: 'Document' },
      { key: 'docType', label: 'Type' },
      { key: 'createdAt', label: 'Raised' },
      { key: 'priority', label: 'Priority' },
      { key: 'status', label: 'Status' },
      { key: 'lines', label: 'Lines' },
    ],
    rows: docs.map((d) => ({
      docNo: d.docNo,
      docType: d.docType,
      createdAt: iso(d.createdAt),
      priority: priority(d),
      status: d.status,
      lines: Array.isArray(d.lines) ? (d.lines as unknown[]).length : 0,
    })),
    totals: {
      indents: docs.filter((d) => d.docType === 'requisition').length,
      returns: docs.filter((d) => d.docType === 'return_to_store').length,
      ...countBy(docs, (d) => d.status, 'status_'),
      ...countBy(docs.filter((d) => d.docType === 'requisition'), priority, 'priority_'),
    },
  };
};

const controlledDrugs: Builder = async (scope) => {
  const regs = await prisma.controlledDrugRegister.findMany({
    where: {
      hospitalId: scope.hospitalId,
      shiftDate: { gte: toDateOnly(scope.start), lt: toDateOnly(scope.end) },
      ...(scope.ward ? { wardId: scope.ward.id } : {}),
    },
    include: { item: { select: { name: true } } },
    orderBy: [{ shiftDate: 'asc' }, { shiftName: 'asc' }],
  });
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    title: 'Controlled drug register',
    columns: [
      { key: 'shiftDate', label: 'Date' },
      { key: 'shift', label: 'Shift' },
      { key: 'drug', label: 'Drug' },
      { key: 'opening', label: 'Opening' },
      { key: 'received', label: 'Received' },
      { key: 'given', label: 'Given' },
      { key: 'wasted', label: 'Wasted' },
      { key: 'returned', label: 'Returned' },
      { key: 'closing', label: 'Closing' },
      { key: 'counted', label: 'Counted' },
      { key: 'discrepancy', label: 'Discrepancy' },
      { key: 'status', label: 'Status' },
    ],
    rows: regs.map((r) => ({
      shiftDate: r.shiftDate.toISOString().slice(0, 10),
      shift: r.shiftName,
      drug: r.item.name,
      opening: num(r.openingBalance),
      received: num(r.received),
      given: num(r.given),
      wasted: num(r.wasted),
      returned: num(r.returned),
      closing: num(r.closingBalance),
      counted: num(r.countedBalance),
      discrepancy: num(r.discrepancy),
      status: r.status,
    })),
    totals: {
      registers: regs.length,
      open: regs.filter((r) => r.status === 'open').length,
      discrepancies: regs.filter((r) => r.status === 'discrepancy' || (r.discrepancy !== null && Number(r.discrepancy) !== 0)).length,
    },
  };
};

const BUILDERS: Record<NurseReportName, Builder> = {
  census,
  'dose-timeliness': doseTimeliness,
  'vitals-compliance': vitalsCompliance,
  escalations,
  'handover-rate': handoverRate,
  tasks,
  falls,
  'pressure-sores': pressureSores,
  incidents,
  'devices-due': devicesDue,
  io,
  icu,
  indents,
  'controlled-drugs': controlledDrugs,
};

export function isNurseReport(name: string): name is NurseReportName {
  return (NURSE_REPORTS as readonly string[]).includes(name);
}

export async function runNurseReport(
  hospitalId: string,
  report: string,
  q: { ward?: string; from?: string; to?: string },
): Promise<NurseReportResult> {
  if (!isNurseReport(report)) throw httpError(404, 'NOT_FOUND', `Unknown report: ${report}. Reports: ${NURSE_REPORTS.join(', ')}`);
  const scope = await buildScope(hospitalId, q);
  const result = await BUILDERS[report](scope);
  return {
    report,
    ward: scope.ward,
    from: istDateStr(scope.start),
    to: istDateStr(new Date(scope.end.getTime() - 1)),
    generatedAt: new Date().toISOString(),
    ...result,
  };
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV: header row of column labels, then one line per row */
export function reportToCsv(result: NurseReportResult): string {
  const lines = [result.columns.map((c) => csvCell(c.label)).join(',')];
  for (const row of result.rows) lines.push(result.columns.map((c) => csvCell(row[c.key])).join(','));
  return `${lines.join('\r\n')}\r\n`;
}
