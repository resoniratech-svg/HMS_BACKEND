import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { EscalatePatientInput, EscalationResponseInput } from './alerts.schemas';
import { evaluateNurseAccess } from '../common/nurseAccess';
import { createEscalatingAlert, EscalationRole } from '../../clinical/escalation/escalation.service';

const httpError = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code });

// Alerts addressed to these roles are for nursing; any other role (duty doctor, consultant, MOD…) is a doctor's alert
const NURSE_ROLE_CODES = ['assigned_nurse', 'charge_nurse', 'nursing_superintendent', 'nurse'];
const OPEN_STATUSES = ['open', 'escalated'];

function isNurseActionable(alert: { toUserId: string | null; toRoleCode: string | null }, userId: string) {
  if (alert.toUserId === userId) return true;
  if (alert.toUserId && alert.toUserId !== userId && !NURSE_ROLE_CODES.includes(alert.toRoleCode ?? '')) return false;
  return alert.toRoleCode === null || NURSE_ROLE_CODES.includes(alert.toRoleCode);
}

/**
 * Alerts for this nurse (PART Module 12): addressed to her, or for patients she has full access to
 * (assignment, charge nurse ward, area role, incoming transfer, break-glass). Critical first.
 */
export async function getNurseAlerts(hospitalId: string, userId: string, status?: string) {
  const statusFilter = !status || status === 'active' ? { in: OPEN_STATUSES } : status === 'all' ? undefined : status;
  const candidates = await prisma.alert.findMany({
    where: { hospitalId, ...(statusFilter ? { status: statusFilter } : {}) },
    include: {
      patient: { select: { fullName: true, patientNo: true } },
      encounter: { select: { encounterNo: true, currentBed: { select: { code: true } } } },
    },
    orderBy: [{ level: 'desc' }, { createdAt: 'desc' }],
    take: 500,
  });

  const access = new Map<string, boolean>();
  const visible = [];
  for (const a of candidates) {
    let allowed = a.toUserId === userId;
    if (!allowed && a.encounterId) {
      if (!access.has(a.encounterId)) {
        access.set(a.encounterId, (await evaluateNurseAccess(hospitalId, userId, { encounterId: a.encounterId })).allowed);
      }
      allowed = access.get(a.encounterId)!;
    }
    if (!allowed) continue;
    visible.push({
      id: a.id,
      level: a.level,
      alertType: a.alertType,
      message: a.message,
      status: a.status,
      encounterId: a.encounterId,
      patientId: a.patientId,
      patientName: a.patient?.fullName || 'General',
      patientNo: a.patient?.patientNo,
      bedCode: a.encounter?.currentBed?.code,
      toUserId: a.toUserId,
      toRoleCode: a.toRoleCode,
      addressedToMe: a.toUserId === userId,
      canAcknowledge: OPEN_STATUSES.includes(a.status) && isNurseActionable(a, userId),
      escalationCount: Array.isArray(a.escalations) ? Math.max(0, (a.escalations as unknown[]).length - 1) : 0,
      createdAt: a.createdAt,
      ackDueAt: a.ackDueAt,
      overdue: !!a.ackDueAt && OPEN_STATUSES.includes(a.status) && a.ackDueAt < new Date(),
      acknowledgedAt: a.acknowledgedAt,
      actionNote: a.actionNote,
    });
    if (visible.length >= 200) break;
  }
  return visible;
}

/**
 * Acknowledge a clinical alert: only an open / escalated alert addressed to this nurse, to a nursing role, or
 * untargeted for a patient she has full access to. Doctor-addressed alerts are acknowledged by the doctor.
 */
export async function acknowledgeAlert(
  hospitalId: string,
  userId: string,
  alertId: string,
  actionNote?: string,
) {
  if (!/^[0-9a-f-]{36}$/i.test(alertId)) throw httpError(404, 'NOT_FOUND', 'Alert not found');
  const alert = await prisma.alert.findFirst({
    where: { id: alertId, hospitalId },
  });
  if (!alert) throw httpError(404, 'NOT_FOUND', 'Alert not found');
  if (!OPEN_STATUSES.includes(alert.status)) {
    throw httpError(409, 'ALERT_NOT_OPEN', `Alert is already ${alert.status}`);
  }
  if (!isNurseActionable(alert, userId)) {
    throw httpError(403, 'FORBIDDEN', `This alert is addressed to the ${alert.toRoleCode ?? 'doctor'}; it cannot be acknowledged by a nurse`);
  }
  if (alert.toUserId !== userId) {
    const access = alert.encounterId ? await evaluateNurseAccess(hospitalId, userId, { encounterId: alert.encounterId }) : null;
    if (!access?.allowed) throw httpError(403, 'NO_PATIENT_ACCESS', 'No access to this patient');
  }

  const now = new Date();
  const note = actionNote?.trim() || 'Acknowledged by nurse';
  const updated = await prisma.alert.updateMany({
    where: { id: alert.id, status: { in: OPEN_STATUSES } },
    data: {
      status: 'acknowledged',
      acknowledgedBy: userId,
      acknowledgedAt: now,
      actionNote: note,
    },
  });
  if (updated.count === 0) throw httpError(409, 'ALERT_NOT_OPEN', 'Alert was acknowledged by someone else');

  await audit({
    hospitalId,
    userId,
    module: 'nurse',
    action: 'nurse.alert_acknowledged',
    entityId: alert.id,
    oldValues: { status: alert.status },
    newValues: { status: 'acknowledged', actionNote: note },
  });

  return {
    success: true,
    message: 'Alert acknowledged.',
    alert: { id: alert.id, status: 'acknowledged', acknowledgedBy: userId, acknowledgedAt: now, actionNote: note },
  };
}

const START_ROLE: Record<EscalatePatientInput['toRoleCode'], EscalationRole> = {
  duty_doctor: 'duty_doctor',
  consultant: 'primary_consultant',
  mod: 'manager_on_duty',
};

/**
 * Nurse-initiated clinical escalation (SBAR) to the duty doctor / consultant / MOD through the shared escalation
 * chain: deadline from hospital_settings 'escalation'.nurse_to_doctor; unacknowledged → next level.
 */
export async function escalatePatient(
  hospitalId: string,
  nurseUserId: string,
  encounterId: string,
  input: EscalatePatientInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: { patient: true, currentBed: true },
  });

  const sbarText = `S: ${input.sbar.situation} | B: ${input.sbar.background || 'Inpatient'} | A: ${input.sbar.assessment} | R: ${input.sbar.recommendation}`;
  const message = `[NURSE ESCALATION - ${input.urgency.toUpperCase()}] Bed ${encounter.currentBed?.code || 'N/A'}: ${sbarText}`;
  const startRole = START_ROLE[input.toRoleCode];

  const alert = await createEscalatingAlert(hospitalId, {
    encounterId: encounter.id,
    patientId: encounter.patientId,
    alertType: 'nurse_escalation',
    level: input.urgency === 'stat' ? 3 : 2,
    message,
    window: 'nurse_to_doctor',
    startRole,
    alsoNotify: startRole === 'primary_consultant' ? [] : ['primary_consultant'],
    sourceType: 'nurse_escalation',
    sourceId: encounter.id,
  });

  // Document escalation in clinical notes
  await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      noteType: 'nursing_note',
      freeText: message,
      content: {
        escalation: true,
        urgency: input.urgency,
        toRoleCode: input.toRoleCode,
        sbar: input.sbar,
        alertId: alert.id,
        escalatedTo: { role: alert.toRoleCode, userId: alert.toUserId },
      },
      authorId: nurseUserId,
      authorRole: 'nurse',
      status: 'signed',
      signedAt: new Date(),
    },
  });

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.patient_escalated',
    entityId: alert.id,
    newValues: { urgency: input.urgency, toRoleCode: input.toRoleCode, toUserId: alert.toUserId },
  });

  return {
    success: true,
    message: `Patient escalated to ${alert.toRoleCode} successfully.`,
    alert: {
      id: alert.id,
      level: alert.level,
      message: alert.message,
      toUserId: alert.toUserId,
      toRoleCode: alert.toRoleCode,
      ackDueAt: alert.ackDueAt,
    },
  };
}

/**
 * The doctor's response to a nurse escalation (SBAR), recorded by the nurse: who responded, what was advised and
 * done. Closes the escalation (acknowledged by the responding doctor) so it stops moving up the chain, and
 * documents it in a nursing note. Only nurse escalations of this encounter; other doctor alerts are not touched.
 */
export async function recordEscalationResponse(
  hospitalId: string,
  nurseUserId: string,
  encounterId: string,
  alertId: string,
  input: EscalationResponseInput,
) {
  if (!/^[0-9a-f-]{36}$/i.test(alertId)) throw httpError(404, 'NOT_FOUND', 'Escalation not found');
  const alert = await prisma.alert.findFirst({
    where: { id: alertId, hospitalId, encounterId, alertType: 'nurse_escalation' },
  });
  if (!alert) throw httpError(404, 'NOT_FOUND', 'Escalation not found');
  if (!OPEN_STATUSES.includes(alert.status)) {
    throw httpError(409, 'ALERT_NOT_OPEN', `Escalation is already ${alert.status}`);
  }

  const doctorId = input.respondedBy ?? alert.toUserId;
  const doctor = doctorId
    ? await prisma.user.findFirst({ where: { id: doctorId, hospitalId, role: 'doctor', status: 'active' }, select: { id: true, name: true } })
    : null;
  if (!doctor) throw httpError(400, 'VALIDATION_ERROR', 'respondedBy must be an active doctor of this hospital');

  const respondedAt = input.respondedAt ? new Date(input.respondedAt) : new Date();
  if (respondedAt.getTime() > Date.now() + 5 * 60000 || respondedAt < alert.createdAt) {
    throw httpError(400, 'VALIDATION_ERROR', 'respondedAt must be between the escalation and now');
  }
  const note = [`Response: ${input.response}`, input.actionTaken ? `Action: ${input.actionTaken}` : null].filter(Boolean).join(' | ');

  const updated = await prisma.alert.updateMany({
    where: { id: alert.id, status: { in: OPEN_STATUSES } },
    data: { status: 'acknowledged', acknowledgedBy: doctor.id, acknowledgedAt: respondedAt, actionNote: note },
  });
  if (updated.count === 0) throw httpError(409, 'ALERT_NOT_OPEN', 'Escalation was closed by someone else');

  await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId: alert.patientId!,
      encounterId,
      noteType: 'nursing_note',
      freeText: `Escalation response from Dr ${doctor.name}: ${note}`,
      content: {
        escalationResponse: true,
        alertId: alert.id,
        respondedBy: doctor.id,
        respondedAt: respondedAt.toISOString(),
        response: input.response,
        actionTaken: input.actionTaken ?? null,
      },
      authorId: nurseUserId,
      authorRole: 'nurse',
      status: 'signed',
      signedAt: new Date(),
    },
  });

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.escalation_response_recorded',
    entityId: alert.id,
    oldValues: { status: alert.status },
    newValues: { status: 'acknowledged', respondedBy: doctor.id, response: input.response, actionTaken: input.actionTaken ?? null },
  });

  return {
    success: true,
    alert: { id: alert.id, status: 'acknowledged', acknowledgedBy: doctor.id, acknowledgedAt: respondedAt, actionNote: note },
  };
}
