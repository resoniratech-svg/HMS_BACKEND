import fs from 'fs';
import path from 'path';
import { prisma } from '../../db/prisma';
import { logger } from '../../utils/logger';
import { audit } from '../../utils/audit';
import { env } from '../../config/env';
import { FACTORY_HOSPITAL_DEFAULTS } from '../../config/hospitalDefaults';
import { toDateOnly, addDays } from '../../utils/dates';
import { getNextSequenceNumber } from '../../modules/hospital/common/numbering';
import { createNotification } from '../../modules/hospital/notifications/notifications.service';
import {
  createEscalatingAlert,
  escalateOverdueAlerts,
  getEscalationSettings,
  resolveEscalationRecipient,
  EscalationRole,
} from '../../modules/hospital/clinical/escalation/escalation.service';
import { generateSchedulesForEncounter } from '../../modules/hospital/nurse/mar/mar.service';
import { listOverdueHandoverAcks } from '../../modules/hospital/nurse/handover/handover.service';
import { generateNursingTaskOccurrences } from '../../modules/hospital/nurse/tasks/tasks.service';
import { notifyPendingResultsToNurses } from '../../modules/hospital/clinical/results-gating/resultsGating.service';
import { generateWardCensusPdf, generateWardMarPdf } from '../../modules/hospital/nurse/reports/reports.service';

/**
 * Nurse portal scheduled jobs (PART T6). Every job is idempotent (alerts, tasks and notifications are created
 * once per source) and audited as 'system'. Times follow Asia/Kolkata.
 *
 * Alerts the spec routes to fixed roles ("nurse, then charge nurse", "charge nurse, then MOD") are "managed":
 * they carry their own steps in escalations[0] and have no ack_due_at, so the shared chain job leaves them alone;
 * runNurseManagedAlertSteps moves them along and closes them once the cause is resolved.
 */

const IST_OFFSET_MS = 330 * 60000;
const MINUTE = 60000;
const OPEN_ENCOUNTER_STATUSES = ['admitted', 'open', 'in_consultation', 'awaiting_results', 'discharge_advised'];
const LIVE_ORDER_STATUSES = ['signed', 'verified', 'active'];

/** Start of the IST calendar day containing `d`, as an instant */
function istDayStart(d: Date): Date {
  return new Date(toDateOnly(d).getTime() - IST_OFFSET_MS);
}

function istStamp(d: Date): string {
  const s = new Date(d.getTime() + IST_OFFSET_MS).toISOString(); // YYYY-MM-DDTHH:MM
  return `${s.slice(0, 4)}${s.slice(5, 7)}${s.slice(8, 10)}-${s.slice(11, 13)}${s.slice(14, 16)}`;
}

function formatIst(d: Date | null | undefined): string {
  return d ? d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '-';
}

function parseHm(hm: string): number {
  const [h, m] = String(hm).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

async function jobAudit(hospitalId: string | null, action: string, newValues: Record<string, unknown>) {
  await audit({ hospitalId, action, module: 'nurse', newValues }).catch(() => undefined);
}

/** Hospitals with at least one open encounter: jobs only work where there is clinical activity */
async function activeHospitalIds(onlyHospitalId?: string): Promise<string[]> {
  if (onlyHospitalId) return [onlyHospitalId];
  const rows = await prisma.encounter.findMany({
    where: { status: { in: OPEN_ENCOUNTER_STATUSES } },
    distinct: ['hospitalId'],
    select: { hospitalId: true },
  });
  return rows.map((r) => r.hospitalId);
}

async function hospitalSection(hospitalId: string, section: string): Promise<Record<string, any>> {
  const row = await prisma.hospitalSetting.findUnique({ where: { hospitalId_section: { hospitalId, section } } });
  return (row?.value ?? {}) as Record<string, any>;
}

/**
 * Calls an export another module may not provide yet (cross-worker contract); a missing export logs and skips.
 */
async function optionalCall<T>(load: () => Promise<Record<string, any>>, fn: string, ...args: unknown[]): Promise<{ found: boolean; value?: T }> {
  const mod = await load();
  if (typeof mod[fn] !== 'function') {
    logger.warn({ fn }, 'Nurse job dependency not available; skipping');
    return { found: false };
  }
  return { found: true, value: (await mod[fn](...args)) as T };
}

/** Wards whose beds sit in rooms under the ward (bed → room → ward) */
async function bedsOfWard(hospitalId: string, wardId: string) {
  const rooms = await prisma.location.findMany({ where: { hospitalId, parentId: wardId, locationType: 'room' }, select: { id: true } });
  return prisma.location.findMany({
    where: { hospitalId, locationType: 'bed', status: 'active', parentId: { in: [wardId, ...rooms.map((r) => r.id)] } },
  });
}

async function rosteredUser(hospitalId: string, groups: string[], wardId: string | null, at: Date): Promise<string | null> {
  const rosters = await prisma.dutyRoster.findMany({
    where: { hospitalId, roleGroup: { in: groups }, status: 'published', absent: false, startsAt: { lte: at }, endsAt: { gte: at } },
    orderBy: { startsAt: 'asc' },
    select: { userId: true, wardIds: true },
  });
  const forWard = wardId ? rosters.find((r) => r.wardIds.includes(wardId)) : undefined;
  return (forWard ?? rosters.find((r) => r.wardIds.length === 0) ?? rosters[0])?.userId ?? null;
}

/** The person holding `role` for an encounter, or (ward-level alerts) for a ward */
async function resolveRole(hospitalId: string, role: EscalationRole, encounterId: string | null, wardId: string | null, at: Date) {
  if (encounterId) {
    const encounter = await prisma.encounter.findFirst({
      where: { id: encounterId, hospitalId },
      select: { id: true, currentBedId: true, doctorUserId: true, careTeam: true },
    });
    if (encounter) return resolveEscalationRecipient(hospitalId, role, encounter, at);
  }
  if (role === 'charge_nurse') return rosteredUser(hospitalId, ['charge_nurse'], wardId, at);
  if (role === 'manager_on_duty') return rosteredUser(hospitalId, ['mod'], null, at);
  return resolveEscalationRecipient(hospitalId, role, null, at);
}

async function alertExists(hospitalId: string, alertType: string, sourceType: string, sourceId: string) {
  return prisma.alert.findFirst({ where: { hospitalId, alertType, sourceType, sourceId }, select: { id: true } });
}

interface ManagedAlertInput {
  alertType: string;
  sourceType: string;
  sourceId: string;
  level: 1 | 2 | 3;
  message: string;
  encounterId?: string | null;
  patientId?: string | null;
  wardId?: string | null;
  /** Roles in order; the alert moves to the next one after `stepMinutes` without acknowledgement */
  steps: EscalationRole[];
  stepMinutes: number;
  /** Known recipient for the first step (e.g. the nurse a task is assigned to) */
  firstUserId?: string | null;
}

/** Creates a managed alert once per (type, source); returns false when it already exists */
export async function raiseManagedAlert(hospitalId: string, input: ManagedAlertInput, now: Date = new Date()): Promise<boolean> {
  if (await alertExists(hospitalId, input.alertType, input.sourceType, input.sourceId)) return false;

  let stepIndex = 0;
  let userId: string | null = input.firstUserId ?? null;
  const skipped: EscalationRole[] = [];
  if (!userId) {
    for (; stepIndex < input.steps.length; stepIndex++) {
      userId = await resolveRole(hospitalId, input.steps[stepIndex], input.encounterId ?? null, input.wardId ?? null, now);
      if (userId) break;
      skipped.push(input.steps[stepIndex]);
    }
    if (!userId) stepIndex = input.steps.length - 1;
  }
  const role = input.steps[stepIndex];

  const alert = await prisma.alert.create({
    data: {
      hospitalId,
      patientId: input.patientId ?? null,
      encounterId: input.encounterId ?? null,
      alertType: input.alertType,
      level: input.level,
      message: input.message,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      toUserId: userId,
      toRoleCode: role,
      ackDueAt: null,
      escalations: [
        {
          role,
          userId,
          at: now.toISOString(),
          managed: true,
          steps: input.steps,
          stepIndex,
          stepMinutes: input.stepMinutes,
          wardId: input.wardId ?? null,
          ...(skipped.length ? { skipped } : {}),
        },
      ] as any,
      status: 'open',
    },
  });
  if (userId) {
    await createNotification(hospitalId, userId, {
      type: `ALERT_${input.alertType.toUpperCase()}`,
      title: input.level >= 3 ? 'Critical alert' : 'Nursing alert',
      body: input.message,
      data: { alertId: alert.id, encounterId: input.encounterId ?? null },
    }).catch(() => undefined);
  }
  return true;
}

const NURSE_JOB_ALERT_TYPES = [
  'dose_overdue',
  'vitals_overdue',
  'handover_ack_overdue',
  'bed_not_received',
  'task_overdue',
  'device_review_due',
  'beds_unassigned',
];

// Whether the cause of an alert raised by these jobs has gone away (dose charted, handover acknowledged, …)
async function managedAlertResolved(alert: { hospitalId: string; alertType: string; sourceId: string | null; encounterId: string | null; createdAt: Date }) {
  const id = alert.sourceId ?? '';
  switch (alert.alertType) {
    case 'dose_overdue': {
      const row = await prisma.medicationAdministration.findFirst({ where: { id, hospitalId: alert.hospitalId }, select: { status: true } });
      return !row || row.status !== 'due';
    }
    case 'handover_ack_overdue': {
      const row = await prisma.handover.findFirst({ where: { id, hospitalId: alert.hospitalId }, select: { status: true } });
      return !row || row.status === 'acknowledged';
    }
    case 'bed_not_received': {
      const row = await prisma.encounterLocation.findFirst({ where: { id, hospitalId: alert.hospitalId }, select: { status: true } });
      return !row || row.status !== 'reserved';
    }
    case 'task_overdue': {
      const row = await prisma.task.findFirst({ where: { id, hospitalId: alert.hospitalId }, select: { status: true } });
      return !row || !['pending', 'in_progress', 'reopened'].includes(row.status);
    }
    case 'device_review_due': {
      const [deviceId, dueMs] = id.split(':');
      const row = await prisma.patientDevice.findFirst({ where: { id: deviceId, hospitalId: alert.hospitalId }, select: { status: true, reviewDueAt: true } });
      return !row || row.status !== 'active' || !row.reviewDueAt || row.reviewDueAt.getTime() > Number(dueMs);
    }
    case 'vitals_overdue': {
      const [, dueMs] = id.split(':');
      if (!alert.encounterId) return true;
      const recorded = await prisma.observation.findFirst({
        where: { hospitalId: alert.hospitalId, encounterId: alert.encounterId, status: 'valid', recordedAt: { gte: new Date(Number(dueMs) - 60 * MINUTE) } },
        select: { id: true },
      });
      return Boolean(recorded);
    }
    case 'beds_unassigned': {
      const [wardId] = id.split(':');
      return (await unassignedOccupiedBeds(alert.hospitalId, wardId, new Date())).length === 0;
    }
    default:
      return false;
  }
}

/**
 * Every 5 min: alerts raised by these jobs whose cause is resolved are closed (dose charted, handover
 * acknowledged, …); managed ones still open move to their next step once `stepMinutes` have passed since the
 * last step without acknowledgement.
 */
export async function runNurseManagedAlertSteps(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  const alerts = await prisma.alert.findMany({
    where: { status: { in: ['open', 'escalated'] }, alertType: { in: NURSE_JOB_ALERT_TYPES }, ...(onlyHospitalId ? { hospitalId: onlyHospitalId } : {}), },
  });
  let closed = 0;
  let stepped = 0;
  for (const alert of alerts) {
    const history = (Array.isArray(alert.escalations) ? alert.escalations : []) as any[];
    const meta = history[0];

    if (await managedAlertResolved(alert)) {
      const res = await prisma.alert.updateMany({
        where: { id: alert.id, status: { in: ['open', 'escalated'] } },
        data: { status: 'closed', actionNote: 'Closed automatically: the cause was resolved' },
      });
      closed += res.count;
      continue;
    }
    if (!meta?.managed || alert.ackDueAt) continue;

    const steps: EscalationRole[] = meta.steps ?? [];
    const current = history[history.length - 1];
    const nextIndex = (current?.stepIndex ?? 0) + 1;
    if (nextIndex >= steps.length) continue;
    if (now.getTime() - new Date(current.at).getTime() < (meta.stepMinutes ?? 15) * MINUTE) continue;

    const nextRole = steps[nextIndex];
    const userId = await resolveRole(alert.hospitalId, nextRole, alert.encounterId, meta.wardId ?? null, now);
    const moved = await prisma.alert.updateMany({
      where: { id: alert.id, toRoleCode: alert.toRoleCode, status: { in: ['open', 'escalated'] } },
      data: {
        toUserId: userId,
        toRoleCode: nextRole,
        level: Math.min(3, alert.level + 1),
        status: 'escalated',
        escalations: [...history, { role: nextRole, userId, at: now.toISOString(), stepIndex: nextIndex }] as any,
      },
    });
    if (moved.count === 0) continue;
    stepped++;
    if (userId) {
      await createNotification(alert.hospitalId, userId, {
        type: 'ALERT_ESCALATED',
        title: 'Escalated alert: not acknowledged in time',
        body: alert.message,
        data: { alertId: alert.id, encounterId: alert.encounterId },
      }).catch(() => undefined);
    }
  }
  if (closed || stepped) await jobAudit(null, 'nurse.job.managed_alerts', { closed, stepped });
  return { checked: alerts.length, closed, stepped };
}

/** Every 5 min: shared escalation timers (chain-managed alerts past their ack deadline) */
export async function runNurseEscalationTimers(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  // Per hospital: the shared escalator handles a bounded batch per call
  const hospitals = await prisma.alert.findMany({
    where: { status: { in: ['open', 'escalated'] }, ackDueAt: { lt: now }, toRoleCode: { not: null }, ...(onlyHospitalId ? { hospitalId: onlyHospitalId } : {}), },
    distinct: ['hospitalId'],
    select: { hospitalId: true },
  });
  let escalated = 0;
  for (const { hospitalId } of hospitals) escalated += (await escalateOverdueAlerts(hospitalId, now)).escalated;
  if (escalated) await jobAudit(null, 'nurse.job.escalation_timers', { escalated });
  return { hospitals: hospitals.length, escalated };
}

/**
 * Every 5 min: scheduled doses still 'due' past hospital_settings 'escalation'.dose_overdue minutes raise one
 * escalating alert starting at the assigned nurse (then the charge nurse and on up the chain). The dose row is not
 * changed (a late dose is recorded when given); the alert closes once the dose is charted.
 */
export async function runNurseOverdueDoses(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  const due = await prisma.medicationAdministration.findMany({
    where: {
      ...(onlyHospitalId ? { hospitalId: onlyHospitalId } : {}),
      status: 'due',
      kind: 'scheduled',
      // Doses missed for more than a day were alerted when they first became overdue
      dueAt: { lt: now, gte: new Date(now.getTime() - 24 * 3600000) },
      encounter: { status: { in: OPEN_ENCOUNTER_STATUSES } },
      medicationOrder: { status: { in: LIVE_ORDER_STATUSES } },
    },
    select: {
      id: true,
      hospitalId: true,
      encounterId: true,
      patientId: true,
      dueAt: true,
      medicationOrder: { select: { name: true, dose: true, doseUnit: true } },
    },
    orderBy: { dueAt: 'asc' },
  });

  const windows = new Map<string, number>();
  let alerted = 0;
  for (const dose of due) {
    if (!windows.has(dose.hospitalId)) windows.set(dose.hospitalId, (await getEscalationSettings(dose.hospitalId)).windows.dose_overdue);
    const windowMin = windows.get(dose.hospitalId)!;
    if (!dose.dueAt || dose.dueAt.getTime() > now.getTime() - windowMin * MINUTE) continue;
    if (await alertExists(dose.hospitalId, 'dose_overdue', 'medication_administration', dose.id)) continue;
    const order = dose.medicationOrder;
    await createEscalatingAlert(dose.hospitalId, {
      encounterId: dose.encounterId,
      patientId: dose.patientId,
      alertType: 'dose_overdue',
      level: 1,
      message: `Dose overdue: ${order?.name ?? 'medicine'} ${order?.dose ?? ''}${order?.doseUnit ? ` ${order.doseUnit}` : ''} was due at ${formatIst(dose.dueAt)}`,
      window: 'dose_overdue',
      startRole: 'assigned_nurse',
      sourceType: 'medication_administration',
      sourceId: dose.id,
      dedupe: true,
    });
    alerted++;
  }
  if (alerted) await jobAudit(null, 'nurse.job.overdue_doses', { alerted });
  return { dueChecked: due.length, alerted };
}

/** Every 5 min: vitals overdue (from the vitals module's schedule) alert the assigned nurse */
export async function runNurseVitalsOverdue(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  let checked = 0;
  let alerted = 0;
  for (const hospitalId of await activeHospitalIds(onlyHospitalId)) {
    const res = await optionalCall<Array<{ encounterId: string; patientId: string; dueAt: Date; wardId?: string | null }>>(
      () => import('../../modules/hospital/nurse/vitals/vitals.service'),
      'listVitalsOverdue',
      hospitalId,
      now,
    );
    if (!res.found) return { checked: 0, alerted: 0, skipped: 1 };
    for (const item of res.value ?? []) {
      checked++;
      const dueAt = new Date(item.dueAt);
      const created = await raiseManagedAlert(
        hospitalId,
        {
          alertType: 'vitals_overdue',
          sourceType: 'vitals_due',
          sourceId: `${item.encounterId}:${dueAt.getTime()}`,
          level: 1,
          message: `Vitals overdue since ${formatIst(dueAt)}`,
          encounterId: item.encounterId,
          patientId: item.patientId,
          wardId: item.wardId ?? null,
          steps: ['assigned_nurse'],
          stepMinutes: 15,
        },
        now,
      );
      if (created) alerted++;
    }
  }
  if (alerted) await jobAudit(null, 'nurse.job.vitals_overdue', { alerted });
  return { checked, alerted };
}

/** Every 5 min: lab / radiology results ready in the last day reach the patient's nurse (once per result) */
export async function runNursePendingResults(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  let notified = 0;
  for (const hospitalId of await activeHospitalIds(onlyHospitalId)) {
    notified += await notifyPendingResultsToNurses(hospitalId, new Date(now.getTime() - 24 * 3600000));
  }
  if (notified) await jobAudit(null, 'nurse.job.pending_results', { notified });
  return { notified };
}

/**
 * Every 5 min: shift handovers not acknowledged by their deadline alert the charge nurse, then the MOD
 * (hospital_settings 'shifts'.handover_ack_timeout_minutes between steps).
 */
export async function runNurseHandoverAckTimeout(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  let checked = 0;
  let alerted = 0;
  for (const hospitalId of await activeHospitalIds(onlyHospitalId)) {
    const shifts = { ...FACTORY_HOSPITAL_DEFAULTS.shifts, ...(await hospitalSection(hospitalId, 'shifts')) };
    const timeout = Number(shifts.handover_ack_timeout_minutes) || 15;

    const overdue = await listOverdueHandoverAcks(hospitalId, now);

    for (const h of overdue) {
      checked++;
      const created = await raiseManagedAlert(
        hospitalId,
        {
          alertType: 'handover_ack_overdue',
          sourceType: 'handover',
          sourceId: h.id,
          level: 2,
          message: `Shift handover${h.shiftName ? ` (${h.shiftName})` : ''} not acknowledged by ${formatIst(h.ackDueAt)}`,
          encounterId: h.encounterId ?? null,
          wardId: (h.wardIds ?? [])[0] ?? null,
          steps: ['charge_nurse', 'manager_on_duty'],
          stepMinutes: timeout,
        },
        now,
      );
      if (created) alerted++;
    }
  }
  if (alerted) await jobAudit(null, 'nurse.job.handover_ack_timeout', { alerted });
  return { checked, alerted };
}

/**
 * Every 15 min: beds reserved longer than hospital_settings 'clinical'.bed_receive_within_minutes (default 60)
 * without the patient being received alert the charge nurse.
 */
export async function runNurseReservedBedsNotReceived(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  const reserved = await prisma.encounterLocation.findMany({
    where: { status: 'reserved', reservedAt: { lt: now }, ...(onlyHospitalId ? { hospitalId: onlyHospitalId } : {}), },
    include: { bed: { select: { code: true, name: true } } },
  });
  const limits = new Map<string, number>();
  let alerted = 0;
  for (const loc of reserved) {
    if (!limits.has(loc.hospitalId)) {
      limits.set(loc.hospitalId, Number((await hospitalSection(loc.hospitalId, 'clinical')).bed_receive_within_minutes) || 60);
    }
    const limit = limits.get(loc.hospitalId)!;
    if (!loc.reservedAt || now.getTime() - loc.reservedAt.getTime() < limit * MINUTE) continue;
    const { resolveBedWardId } = await import('../../modules/hospital/nurse/common/nurseAccess');
    const created = await raiseManagedAlert(
      loc.hospitalId,
      {
        alertType: 'bed_not_received',
        sourceType: 'encounter_location',
        sourceId: loc.id,
        level: 1,
        message: `Bed ${loc.bed?.code ?? ''} reserved at ${formatIst(loc.reservedAt)}; patient not yet received`,
        encounterId: loc.encounterId,
        wardId: await resolveBedWardId(loc.hospitalId, loc.bedId),
        steps: ['charge_nurse'],
        stepMinutes: limit,
      },
      now,
    );
    if (created) alerted++;
  }
  if (alerted) await jobAudit(null, 'nurse.job.beds_not_received', { alerted });
  return { reservedChecked: reserved.length, alerted };
}

/**
 * Every 15 min: overdue nursing tasks alert the nurse they are assigned to (or the bed's nurse).
 * The carried-over count belongs to the not-done action and is never changed here.
 */
export async function runNurseOverdueTasksChecker(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  const overdueTasks = await prisma.task.findMany({
    where: {
      ...(onlyHospitalId ? { hospitalId: onlyHospitalId } : {}),
      taskType: { in: ['nursing', 'sample_collection'] },
      status: { in: ['pending', 'in_progress', 'reopened'] },
      dueAt: { lt: now },
      encounterId: { not: null },
    },
  });

  let alertsRaised = 0;
  for (const task of overdueTasks) {
    const created = await raiseManagedAlert(
      task.hospitalId,
      {
        alertType: 'task_overdue',
        sourceType: 'task',
        sourceId: task.id,
        level: task.priority === 'urgent' ? 2 : 1,
        message: `Nursing task "${task.title}" was due at ${formatIst(task.dueAt)}`,
        encounterId: task.encounterId,
        patientId: task.patientId,
        steps: ['assigned_nurse'],
        stepMinutes: 30,
        firstUserId: task.assignedUserId,
      },
      now,
    );
    if (created) alertsRaised++;
  }
  if (alertsRaised) await jobAudit(null, 'nurse.job.tasks_overdue', { alertsRaised });
  return { overdueTasksChecked: overdueTasks.length, alertsRaised };
}

/** Every 15 min: lines, drains and wounds past their review date alert the assigned nurse */
export async function runNurseDevicesReviewDue(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  const devices = await prisma.patientDevice.findMany({
    where: { status: 'active', reviewDueAt: { lt: now }, ...(onlyHospitalId ? { hospitalId: onlyHospitalId } : {}), },
  });
  let alerted = 0;
  for (const d of devices) {
    const created = await raiseManagedAlert(
      d.hospitalId,
      {
        alertType: 'device_review_due',
        sourceType: 'patient_device',
        sourceId: `${d.id}:${d.reviewDueAt!.getTime()}`,
        level: 1,
        message: `${d.deviceType.replace(/_/g, ' ')}${d.site ? ` (${d.site})` : ''} due for review / change since ${formatIst(d.reviewDueAt)}`,
        encounterId: d.encounterId,
        patientId: d.patientId,
        steps: ['assigned_nurse'],
        stepMinutes: 60,
      },
      now,
    );
    if (created) alerted++;
  }
  if (alerted) await jobAudit(null, 'nurse.job.devices_review_due', { alerted });
  return { devicesChecked: devices.length, alerted };
}

async function unassignedOccupiedBeds(hospitalId: string, wardId: string, at: Date) {
  const beds = (await bedsOfWard(hospitalId, wardId)).filter((b) => b.bedStatus === 'occupied');
  if (!beds.length) return [];
  const assignments = await prisma.nurseAssignment.findMany({
    where: { hospitalId, status: 'active', validFrom: { lte: at }, validTo: { gte: at }, bedIds: { hasSome: beds.map((b) => b.id) } },
    select: { bedIds: true },
  });
  const covered = new Set(assignments.flatMap((a) => a.bedIds));
  return beds.filter((b) => !covered.has(b.id));
}

// Shift times for a ward: ICU / NICU wards (any critical-care bed) use the icu_nicu shifts
function wardShifts(shifts: Record<string, any>, beds: Array<{ attributes: unknown }>): Array<{ start: string; end: string }> {
  const critical = beds.some((b) => ['icu', 'nicu'].includes(String((b.attributes as any)?.bed_type_code ?? '')));
  return (critical ? shifts.icu_nicu : shifts.general_ward) ?? shifts.general_ward ?? [];
}

/**
 * Every 5 min: within 30 minutes of a ward's shift start, occupied beds without an active assignment alert the
 * charge nurse, then the MOD. Nurses whose assignment ends within 30 minutes are told their handover draft is
 * ready (the draft is built on demand by GET /handovers/draft).
 */
export async function runNurseShiftStartChecks(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  let wardsAlerted = 0;
  let draftsNotified = 0;
  const minuteOfDay = Math.floor(((now.getTime() + IST_OFFSET_MS) % 86400000) / MINUTE);
  const dayStart = istDayStart(now);

  for (const hospitalId of await activeHospitalIds(onlyHospitalId)) {
    const shifts = { ...FACTORY_HOSPITAL_DEFAULTS.shifts, ...(await hospitalSection(hospitalId, 'shifts')) };
    const wards = await prisma.location.findMany({ where: { hospitalId, locationType: 'ward', status: 'active' } });

    for (const ward of wards) {
      const beds = await bedsOfWard(hospitalId, ward.id);
      if (!beds.some((b) => b.bedStatus === 'occupied')) continue;
      for (const shift of wardShifts(shifts, beds)) {
        const start = parseHm(shift.start);
        if (minuteOfDay < start || minuteOfDay >= start + 30) continue;
        const unassigned = await unassignedOccupiedBeds(hospitalId, ward.id, now);
        if (!unassigned.length) continue;
        const shiftStartAt = new Date(dayStart.getTime() + start * MINUTE);
        const created = await raiseManagedAlert(
          hospitalId,
          {
            alertType: 'beds_unassigned',
            sourceType: 'ward_shift',
            sourceId: `${ward.id}:${istStamp(shiftStartAt)}`,
            level: 2,
            message: `${ward.name}: ${unassigned.length} occupied bed(s) without an assigned nurse for the ${shift.start} shift (${unassigned.map((b) => b.code).join(', ')})`,
            wardId: ward.id,
            steps: ['charge_nurse', 'manager_on_duty'],
            stepMinutes: Number(shifts.handover_ack_timeout_minutes) || 15,
          },
          now,
        );
        if (created) wardsAlerted++;
      }
    }

    // Handover drafts: assignments ending in the next 30 minutes
    const ending = await prisma.nurseAssignment.findMany({
      where: { hospitalId, status: 'active', validTo: { gt: now, lte: new Date(now.getTime() + 30 * MINUTE) } },
    });
    for (const a of ending) {
      const already = await prisma.notification.findFirst({
        where: { hospitalId, userId: a.nurseUserId, type: 'HANDOVER_DRAFT_READY', data: { path: ['assignmentId'], equals: a.id } },
        select: { id: true },
      });
      if (already) continue;
      await createNotification(hospitalId, a.nurseUserId, {
        type: 'HANDOVER_DRAFT_READY',
        title: 'Shift handover draft ready',
        body: `Your ${a.shiftName} shift ends at ${formatIst(a.validTo)}. The SBAR handover for your ${a.bedIds.length} bed(s) is pre-filled; review and submit it.`,
        link: `/nurse/handovers/draft?shift=${encodeURIComponent(a.shiftName)}`,
        data: { assignmentId: a.id, shiftName: a.shiftName },
      });
      draftsNotified++;
    }
  }
  if (wardsAlerted || draftsNotified) await jobAudit(null, 'nurse.job.shift_start_checks', { wardsAlerted, draftsNotified });
  return { wardsAlerted, draftsNotified };
}

/** Every 15 min: nursing task occurrences from nursing_task orders and care-plan interventions (tasks module) */
export async function runNurseTaskOccurrences(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  let created = 0;
  for (const hospitalId of await activeHospitalIds(onlyHospitalId)) {
    created += (await generateNursingTaskOccurrences(hospitalId, now)).created;
  }
  if (created) await jobAudit(null, 'nurse.job.task_occurrences', { created });
  return { created };
}

export const DOWNTIME_SNAPSHOT_KEEP = 24;

export function downtimeDir(hospitalId: string, wardId: string): string {
  return path.resolve(process.cwd(), env.UPLOAD_DIR, 'downtime', hospitalId, wardId);
}

/** Latest snapshot file of a kind for a ward, or null */
export function latestDowntimeSnapshot(hospitalId: string, wardId: string, kind: 'ward-list' | 'mar'): string | null {
  const dir = downtimeDir(hospitalId, wardId);
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(`-${kind}.pdf`)).sort();
  return files.length ? path.join(dir, files[files.length - 1]) : null;
}

function pruneSnapshots(dir: string, kind: string) {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(`-${kind}.pdf`)).sort();
  for (const f of files.slice(0, Math.max(0, files.length - DOWNTIME_SNAPSHOT_KEEP))) fs.unlinkSync(path.join(dir, f));
}

/**
 * Hourly: ward list and 24 h MAR PDFs per ward with admitted patients, for printing during downtime.
 * One file per IST hour (a re-run in the same hour overwrites it); the last 24 of each kind are kept.
 */
export async function runNurseDowntimeSnapshots(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  let wards = 0;
  let files = 0;
  const stamp = istStamp(now).slice(0, 11); // YYYYMMDD-HH
  for (const hospitalId of onlyHospitalId ? [onlyHospitalId] : await activeHospitalIds()) {
    const candidates = await prisma.location.findMany({ where: { hospitalId, locationType: 'ward', status: 'active' }, select: { id: true } });
    for (const ward of candidates) {
      const beds = await bedsOfWard(hospitalId, ward.id);
      const admitted = await prisma.encounter.count({
        where: { hospitalId, status: { in: OPEN_ENCOUNTER_STATUSES }, currentBedId: { in: beds.map((b) => b.id) } },
      });
      if (!admitted) continue;
      const dir = downtimeDir(hospitalId, ward.id);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${stamp}-ward-list.pdf`), await generateWardCensusPdf(hospitalId, ward.id));
      fs.writeFileSync(path.join(dir, `${stamp}-mar.pdf`), await generateWardMarPdf(hospitalId, ward.id, now));
      pruneSnapshots(dir, 'ward-list');
      pruneSnapshots(dir, 'mar');
      wards++;
      files += 2;
    }
    if (wards) await jobAudit(hospitalId, 'nurse.job.downtime_snapshots', { wards, files });
  }
  return { wards, files };
}

/** Daily 00:30 (and on demand): dose schedules for admitted patients extended to 48 hours ahead */
export async function runNurseMarScheduleGenerator(onlyHospitalId?: string): Promise<Record<string, number>> {
  const activeEncounters = await prisma.encounter.findMany({
    where: { status: { in: ['admitted', 'open'] }, ...(onlyHospitalId ? { hospitalId: onlyHospitalId } : {}) },
    select: { id: true, hospitalId: true },
  });

  let totalDosesGenerated = 0;
  for (const enc of activeEncounters) {
    try {
      const res = await generateSchedulesForEncounter(enc.hospitalId, enc.id, 48);
      totalDosesGenerated += res.createdCount;
    } catch (err) {
      logger.error({ err, encounterId: enc.id }, 'Failed to generate MAR schedule for encounter');
    }
  }
  if (totalDosesGenerated) await jobAudit(null, 'nurse.job.mar_schedule', { dosesGenerated: totalDosesGenerated });
  return { encountersProcessed: activeEncounters.length, dosesGenerated: totalDosesGenerated };
}

/**
 * Daily 00:30: controlled-drug register rows for today's shifts, for every ward / drug / shift that had a
 * register yesterday (opening balance carried forward by the medication module).
 */
export async function runNurseControlledDrugRegisters(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  const today = toDateOnly(now);
  const yesterday = addDays(today, -1);
  const previous = await prisma.controlledDrugRegister.findMany({
    where: { shiftDate: yesterday, ...(onlyHospitalId ? { hospitalId: onlyHospitalId } : {}), },
    select: { hospitalId: true, wardId: true, itemId: true, shiftName: true },
  });
  let opened = 0;
  let failed = 0;
  for (const r of previous) {
    const exists = await prisma.controlledDrugRegister.findFirst({
      where: { hospitalId: r.hospitalId, wardId: r.wardId, itemId: r.itemId, shiftDate: today, shiftName: r.shiftName },
      select: { id: true },
    });
    if (exists) continue;
    try {
      const res = await optionalCall<{ created?: boolean }>(
        () => import('../../modules/hospital/nurse/mar/controlledDrugs.service'),
        'openControlledDrugRegister',
        r.hospitalId,
        r.wardId,
        r.itemId,
        today,
        r.shiftName,
      );
      if (!res.found) return { previous: previous.length, opened, failed, skipped: 1 };
      if (res.value?.created !== false) opened++;
    } catch (err) {
      failed++;
      logger.error({ err, wardId: r.wardId, itemId: r.itemId }, 'Could not open controlled drug register');
    }
  }
  if (opened) await jobAudit(null, 'nurse.job.controlled_drug_registers', { opened, failed });
  return { previous: previous.length, opened, failed };
}

/**
 * Daily 06:00: nurses whose council registration has expired or expires within 30 days are told, with the
 * nursing superintendent and HR (charting is blocked automatically once it expires).
 */
export async function runNurseRegistrationExpiry(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  const soon = new Date(now.getTime() + 30 * 86400000);
  const dayStart = istDayStart(now);
  const nurses = await prisma.user.findMany({
    where: { role: 'nurse', status: 'active', hospitalId: onlyHospitalId ?? { not: null } },
    select: { id: true, name: true, hospitalId: true, profile: true },
  });

  let expiring = 0;
  let notified = 0;
  const leadersByHospital = new Map<string, string[]>();
  for (const nurse of nurses) {
    const clinical = (nurse.profile as any)?.clinical ?? {};
    const expiry = clinical.registration_expiry ? new Date(clinical.registration_expiry) : null;
    if (!expiry || Number.isNaN(expiry.getTime()) || expiry > soon) continue;
    expiring++;
    const hospitalId = nurse.hospitalId!;
    if (!leadersByHospital.has(hospitalId)) {
      const leaders = await prisma.user.findMany({
        where: { hospitalId, status: 'active', OR: [{ subRole: 'nursing_superintendent' }, { role: 'hr' }] },
        select: { id: true },
      });
      leadersByHospital.set(hospitalId, leaders.map((l) => l.id));
    }
    const expired = expiry <= now;
    const body = expired
      ? `Nursing council registration of ${nurse.name} expired on ${formatIst(expiry)}. Charting is suspended until it is renewed.`
      : `Nursing council registration of ${nurse.name} expires on ${formatIst(expiry)}.`;
    for (const userId of new Set([nurse.id, ...leadersByHospital.get(hospitalId)!])) {
      const already = await prisma.notification.findFirst({
        where: {
          hospitalId,
          userId,
          type: 'NURSE_REGISTRATION_EXPIRY',
          createdAt: { gte: dayStart },
          data: { path: ['nurseUserId'], equals: nurse.id },
        },
        select: { id: true },
      });
      if (already) continue;
      await createNotification(hospitalId, userId, {
        type: 'NURSE_REGISTRATION_EXPIRY',
        title: expired ? 'Nursing registration expired' : 'Nursing registration expiring',
        body,
        data: { nurseUserId: nurse.id, expiry: expiry.toISOString(), expired },
      });
      notified++;
    }
  }
  if (notified) await jobAudit(null, 'nurse.job.registration_expiry', { expiring, notified });
  return { nursesChecked: nurses.length, expiring, notified };
}

const REASSESSMENT_KINDS = [
  { kind: 'fall_risk', label: 'fall risk' },
  { kind: 'pressure_sore', label: 'pressure sore risk' },
];

/**
 * Daily 06:00: admitted patients whose latest fall / pressure-sore risk assessment is older than
 * hospital_settings 'clinical'.reassessment_interval_hours (default 24) get a reassessment task for the
 * assigned nurse (one open task per patient and kind).
 */
export async function runNurseReassessmentsDue(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  let tasksCreated = 0;
  for (const hospitalId of await activeHospitalIds(onlyHospitalId)) {
    const clinical = await hospitalSection(hospitalId, 'clinical');
    const intervals = clinical.reassessment_interval_hours;
    const encounters = await prisma.encounter.findMany({
      where: { hospitalId, encounterType: 'ipd', status: { in: ['admitted', 'discharge_advised'] }, currentBedId: { not: null } },
      select: { id: true, patientId: true, admittedAt: true, createdAt: true, currentBedId: true, doctorUserId: true, careTeam: true },
    });
    for (const enc of encounters) {
      for (const { kind, label } of REASSESSMENT_KINDS) {
        const hours = Number(typeof intervals === 'object' ? intervals?.[kind] : intervals) || 24;
        const latest = await prisma.clinicalNote.findFirst({
          where: { hospitalId, encounterId: enc.id, noteType: 'risk_assessment', content: { path: ['assessmentType'], equals: kind } },
          orderBy: { appliesAt: 'desc' },
          select: { appliesAt: true },
        });
        const since = latest?.appliesAt ?? enc.admittedAt ?? enc.createdAt;
        if (now.getTime() - since.getTime() < hours * 3600000) continue;
        const sourceType = `reassess_${kind}`;
        const open = await prisma.task.findFirst({
          where: { hospitalId, sourceType, sourceId: enc.id, status: { in: ['pending', 'in_progress', 'reopened'] } },
          select: { id: true },
        });
        if (open) continue;
        const nurseId = await resolveEscalationRecipient(hospitalId, 'assigned_nurse', enc, now);
        await prisma.task.create({
          data: {
            hospitalId,
            taskNo: await getNextSequenceNumber(hospitalId, 'task'),
            taskType: 'nursing',
            title: `Reassess ${label}`,
            priority: 'normal',
            patientId: enc.patientId,
            encounterId: enc.id,
            assignedUserId: nurseId,
            dueAt: now,
            sourceType,
            sourceId: enc.id,
            details: { reason: latest ? `Last assessed ${formatIst(latest.appliesAt)}` : 'No assessment since admission', intervalHours: hours },
            status: 'pending',
          },
        });
        tasksCreated++;
      }
    }
    if (tasksCreated) await jobAudit(hospitalId, 'nurse.job.reassessments_due', { tasksCreated });
  }
  return { tasksCreated };
}

// Locations that keep a crash cart: hospital_settings 'clinical'.crash_cart_location_codes, else these codes
const DEFAULT_CRASH_CART_CODES = ['ER', 'ED', 'EMERGENCY', 'ICU', 'MICU', 'SICU', 'CCU', 'NICU', 'PICU', 'OT'];

/**
 * Daily 08:00: every crash-cart location (exact location code) without a CRASH_CART_DAILY inspection
 * today (IST) gets one reminder alert per day.
 */
export async function runNurseCrashCartReminder(now: Date = new Date(), onlyHospitalId?: string): Promise<Record<string, number>> {
  const dayStart = istDayStart(now);
  const hospitals = await prisma.hospital.findMany({ where: { status: 'active', ...(onlyHospitalId ? { id: onlyHospitalId } : {}) }, select: { id: true } });
  let locationsChecked = 0;
  let remindersGenerated = 0;

  for (const { id: hospitalId } of hospitals) {
    const configured = (await hospitalSection(hospitalId, 'clinical')).crash_cart_location_codes;
    const codes: string[] = (Array.isArray(configured) && configured.length ? configured : DEFAULT_CRASH_CART_CODES).map((c: string) => c.toUpperCase());
    const locations = (
      await prisma.location.findMany({ where: { hospitalId, status: 'active', locationType: { notIn: ['bed', 'room'] } } })
    ).filter((l) => codes.includes(l.code.toUpperCase()));

    for (const loc of locations) {
      locationsChecked++;
      const inspected = await prisma.complianceRecord.findFirst({
        where: {
          hospitalId,
          checklistCode: 'CRASH_CART_DAILY',
          createdAt: { gte: dayStart },
          OR: [{ area: { equals: loc.code, mode: 'insensitive' } }, { area: { equals: loc.name, mode: 'insensitive' } }],
        },
        select: { id: true },
      });
      if (inspected) continue;
      const reminded = await prisma.alert.findFirst({
        where: { hospitalId, alertType: 'crash_cart_inspection_due', sourceId: loc.id, createdAt: { gte: dayStart } },
        select: { id: true },
      });
      if (reminded) continue;
      await prisma.alert.create({
        data: {
          hospitalId,
          alertType: 'crash_cart_inspection_due',
          level: 1,
          message: `Daily crash cart inspection pending for ${loc.name} (${loc.code}).`,
          sourceType: 'location',
          sourceId: loc.id,
          toUserId: await rosteredUser(hospitalId, ['charge_nurse'], loc.locationType === 'ward' ? loc.id : null, now),
          toRoleCode: 'charge_nurse',
          status: 'open',
        },
      });
      remindersGenerated++;
    }
    if (remindersGenerated) await jobAudit(hospitalId, 'nurse.job.crash_cart_reminder', { remindersGenerated });
  }
  return { locationsChecked, remindersGenerated };
}
