import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { resolveEscalationRecipient } from '../../clinical/escalation/escalation.service';
import { createNotification } from '../../notifications/notifications.service';
import { CreateIncidentInput, ReviewIncidentInput } from './incidents.schemas';

function httpError(status: number, code: string, message: string) {
  return Object.assign(new Error(message), { status, code });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SERIOUS_HARM = ['moderate', 'severe', 'death'];
// Always reviewed at once whatever the harm
const ALWAYS_ALERT = ['wrong_patient', 'transfusion_reaction'];

/**
 * Incident review belongs to nursing leadership / quality (Module 21): hospital admin, a nursing superintendent,
 * or the superintendent / MOD on duty.
 */
export async function isIncidentReviewer(hospitalId: string, userId: string): Promise<boolean> {
  const user = await prisma.user.findFirst({ where: { id: userId, hospitalId }, select: { role: true, subRole: true } });
  if (!user) return false;
  if (user.role === 'hospital_admin' || ['nursing_superintendent', 'mod', 'manager_on_duty'].includes(user.subRole ?? '')) return true;
  const now = new Date();
  const roster = await prisma.dutyRoster.findFirst({
    where: {
      hospitalId,
      userId,
      status: 'published',
      absent: false,
      startsAt: { lte: now },
      endsAt: { gte: now },
      roleGroup: { in: ['superintendent', 'nursing_superintendent', 'mod'] },
    },
  });
  return !!roster;
}

const includeRefs = {
  patient: { select: { id: true, patientNo: true, fullName: true } },
  reporter: { select: { id: true, name: true, role: true } },
} as const;

/**
 * Report a Clinical or Operational Incident (fall, med error, needle stick, etc.). Numbers come from the hospital
 * counter (concurrency safe); serious harm alerts the nursing superintendent and the treating doctor.
 */
export async function createIncident(
  hospitalId: string,
  nurseUserId: string,
  userRole: string,
  input: CreateIncidentInput,
) {
  const now = new Date();
  const occurredAt = input.occurredAt ? new Date(input.occurredAt) : now;
  if (occurredAt.getTime() > now.getTime() + 5 * 60000) {
    throw httpError(400, 'VALIDATION_ERROR', 'Incident time cannot be in the future');
  }

  let patientId = input.patientId ?? null;
  const encounterId = input.encounterId ?? null;
  if (encounterId) {
    const encounter = await prisma.encounter.findFirst({ where: { id: encounterId, hospitalId }, select: { patientId: true } });
    if (!encounter) throw httpError(404, 'NOT_FOUND', 'Encounter not found');
    if (patientId && patientId !== encounter.patientId) throw httpError(400, 'VALIDATION_ERROR', 'Encounter belongs to a different patient');
    patientId = encounter.patientId;
  } else if (patientId) {
    const patient = await prisma.patient.findFirst({ where: { id: patientId, hospitalId }, select: { id: true } });
    if (!patient) throw httpError(404, 'NOT_FOUND', 'Patient not found');
  }

  const incidentNo = await getNextSequenceNumber(hospitalId, 'incident');

  const incident = await prisma.incident.create({
    data: {
      hospitalId,
      branchId: input.branchId ?? null,
      incidentNo,
      incidentType: input.incidentType,
      patientId,
      encounterId,
      occurredAt,
      locationId: input.locationId ?? null,
      description: input.description,
      harmLevel: input.harmLevel,
      immediateAction: input.immediateAction ?? null,
      informed: (input.informed as any) ?? [],
      reportedBy: nurseUserId,
      status: 'reported',
    },
    include: includeRefs,
  });

  const urgent = SERIOUS_HARM.includes(input.harmLevel) || ALWAYS_ALERT.includes(input.incidentType);
  let alertId: string | null = null;
  if (urgent) {
    const message = `INCIDENT ${incidentNo} (${input.incidentType.replace(/_/g, ' ')}, harm: ${input.harmLevel}) reported by ${incident.reporter.name}. Review required.`;
    const level = input.harmLevel === 'severe' || input.harmLevel === 'death' ? 3 : 2;
    // Incident review is a nursing-governance duty, outside the clinical escalation chain: the superintendent on
    // duty (else the MOD) gets it, the treating doctor is informed for patient incidents
    const supt =
      (await resolveEscalationRecipient(hospitalId, 'nursing_superintendent', null)) ??
      (await resolveEscalationRecipient(hospitalId, 'manager_on_duty', null));
    const alert = await prisma.alert.create({
      data: {
        hospitalId,
        patientId,
        encounterId,
        alertType: 'incident_reported',
        level,
        message,
        sourceType: 'incident',
        sourceId: incident.id,
        toUserId: supt,
        toRoleCode: 'nursing_superintendent',
        ackDueAt: new Date(Date.now() + 15 * 60000),
        status: 'open',
      },
    });
    alertId = alert.id;
    const encounter = encounterId
      ? await prisma.encounter.findFirst({ where: { id: encounterId }, select: { id: true, currentBedId: true, doctorUserId: true, careTeam: true } })
      : null;
    const doctor = encounter ? await resolveEscalationRecipient(hospitalId, 'treating_doctor', encounter) : null;
    for (const userId of [...new Set([supt, doctor].filter(Boolean) as string[])]) {
      await createNotification(hospitalId, userId, {
        type: 'ALERT_INCIDENT_REPORTED',
        title: 'Incident reported',
        body: message,
        data: { incidentId: incident.id, alertId: alert.id },
      }).catch(() => {});
    }
  }

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.incident_reported',
    entityId: incident.id,
    newValues: { incidentNo, incidentType: input.incidentType, harmLevel: input.harmLevel, alerted: urgent, reporterRole: userRole },
  });

  return { success: true, incident, alertId };
}

const NEXT_STATUS: Record<string, string[]> = {
  reported: ['under_review', 'closed'],
  under_review: ['under_review', 'closed'],
  closed: [],
};

/**
 * Review & Close an Incident: nursing superintendent / MOD / admin only, never the reporter; closed is final.
 */
export async function reviewIncident(
  hospitalId: string,
  incidentId: string,
  reviewerUserId: string,
  userRole: string,
  input: ReviewIncidentInput,
) {
  const incident = UUID.test(incidentId) ? await prisma.incident.findFirst({ where: { id: incidentId, hospitalId } }) : null;
  if (!incident) throw httpError(404, 'NOT_FOUND', 'Incident not found');
  if (!(await isIncidentReviewer(hospitalId, reviewerUserId))) {
    throw httpError(403, 'FORBIDDEN', 'Only the nursing superintendent or MOD can review incidents');
  }
  if (incident.reportedBy === reviewerUserId) {
    throw httpError(403, 'FORBIDDEN', 'An incident cannot be reviewed by the person who reported it');
  }
  if (!NEXT_STATUS[incident.status]?.includes(input.status)) {
    throw httpError(409, 'INVALID_STATUS', `Incident is ${incident.status}; it cannot move to ${input.status}`);
  }

  const now = new Date();
  const currentReview = (incident.review as Record<string, any>) || {};
  const history = Array.isArray(currentReview.history) ? currentReview.history : [];
  const updatedReview = {
    ...currentReview,
    findings: input.findings,
    actions_taken: input.actionsTaken,
    preventive_measures: input.preventiveMeasures ?? null,
    reviewed_by: reviewerUserId,
    reviewed_at: now.toISOString(),
    history: [...history, { status: input.status, by: reviewerUserId, at: now.toISOString() }],
    ...(input.status === 'closed' && { closed_at: now.toISOString(), closed_by: reviewerUserId }),
  };

  // Conditional on the status read above so two reviewers cannot both move it
  const moved = await prisma.incident.updateMany({
    where: { id: incident.id, status: incident.status },
    data: { review: updatedReview as Prisma.InputJsonValue, status: input.status, updatedAt: now },
  });
  if (moved.count === 0) throw httpError(409, 'INVALID_STATUS', 'Incident was changed by someone else; reload it');

  await audit({
    hospitalId,
    userId: reviewerUserId,
    module: 'nurse',
    action: 'nurse.incident_reviewed',
    entityId: incident.id,
    oldValues: { status: incident.status },
    newValues: { status: input.status, incidentNo: incident.incidentNo, reviewerRole: userRole },
  });

  const updatedIncident = await prisma.incident.findUniqueOrThrow({ where: { id: incident.id }, include: includeRefs });
  return { success: true, incident: updatedIncident };
}

/**
 * List incidents: reviewers see all (with filters); everyone else sees only the incidents they reported.
 */
export async function getIncidents(
  hospitalId: string,
  filters?: { incidentType?: string; harmLevel?: string; status?: string; reportedBy?: string },
  viewer?: { userId: string },
) {
  const where: Prisma.IncidentWhereInput = { hospitalId };
  if (filters?.incidentType) where.incidentType = filters.incidentType;
  if (filters?.harmLevel) where.harmLevel = filters.harmLevel;
  if (filters?.status) where.status = filters.status;
  if (filters?.reportedBy) where.reportedBy = filters.reportedBy;
  if (viewer && !(await isIncidentReviewer(hospitalId, viewer.userId))) where.reportedBy = viewer.userId;

  return prisma.incident.findMany({ where, include: includeRefs, orderBy: { occurredAt: 'desc' }, take: 500 });
}

/**
 * Retrieve a single incident: its reporter or a reviewer.
 */
export async function getIncidentById(hospitalId: string, incidentId: string, viewer?: { userId: string }) {
  const incident = UUID.test(incidentId)
    ? await prisma.incident.findFirst({ where: { id: incidentId, hospitalId }, include: includeRefs })
    : null;
  if (!incident) throw httpError(404, 'NOT_FOUND', 'Incident not found');
  if (viewer && incident.reportedBy !== viewer.userId && !(await isIncidentReviewer(hospitalId, viewer.userId))) {
    throw httpError(403, 'FORBIDDEN', 'Only the reporter or nursing leadership can view this incident');
  }
  return incident;
}
