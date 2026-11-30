import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { writeModLog } from '../../core/mod-log.service';
import { getNextSequenceNumber } from '../../common/numbering';
import { invalidateDashboardCache } from '../dashboard/dashboard.service';
import {
  ListIncidentsQuery,
  ReportIncidentInput,
  EscalateIncidentInput,
  CloseIncidentInput,
} from './incidents.schemas';

export async function listIncidents(
  hospitalId: string,
  query: ListIncidentsQuery,
  branchId?: string | null,
) {
  const where: any = {
    hospitalId,
    incidentType: { not: 'complaint' },
  };

  if (branchId) {
    where.OR = [{ branchId }, { branchId: null }];
  }

  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }

  if (query.incidentType) {
    where.incidentType = query.incidentType;
  }

  if (query.harmLevel) {
    where.harmLevel = query.harmLevel;
  }

  if (query.from || query.to) {
    where.occurredAt = {};
    if (query.from) where.occurredAt.gte = new Date(query.from);
    if (query.to) where.occurredAt.lte = new Date(query.to);
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const [total, items] = await Promise.all([
    prisma.incident.count({ where }),
    prisma.incident.findMany({
      where,
      skip,
      take: limit,
      orderBy: { occurredAt: 'desc' },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
        location: { select: { id: true, name: true, code: true } },
        department: { select: { id: true, name: true, code: true } },
        reporter: { select: { id: true, name: true, role: true } },
        assignedTo: { select: { id: true, name: true, role: true } },
      },
    }),
  ]);

  return {
    items: items.map((i) => ({
      id: i.id,
      incident_no: i.incidentNo,
      incident_type: i.incidentType,
      harm_level: i.harmLevel,
      status: i.status,
      occurred_at: i.occurredAt,
      description: i.description,
      immediate_action: i.immediateAction,
      escalated_to: i.escalatedTo,
      patient: i.patient,
      location: i.location,
      department: i.department,
      reporter: i.reporter,
      assigned_to: i.assignedTo,
      created_at: i.createdAt,
    })),
    total,
    page,
    limit,
    total_pages: Math.ceil(total / limit),
  };
}

export async function getIncidentById(hospitalId: string, incidentId: string) {
  const incident = await prisma.incident.findFirstOrThrow({
    where: { id: incidentId, hospitalId, incidentType: { not: 'complaint' } },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true, gender: true, dob: true } },
      encounter: { select: { id: true, encounterNo: true, encounterType: true, status: true, currentBedId: true } },
      location: { select: { id: true, name: true, code: true } },
      department: { select: { id: true, name: true, code: true } },
      reporter: { select: { id: true, name: true, role: true } },
      assignedTo: { select: { id: true, name: true, role: true } },
    },
  });

  return {
    id: incident.id,
    incident_no: incident.incidentNo,
    incident_type: incident.incidentType,
    harm_level: incident.harmLevel,
    status: incident.status,
    occurred_at: incident.occurredAt,
    description: incident.description,
    immediate_action: incident.immediateAction,
    informed: incident.informed,
    escalated_to: incident.escalatedTo,
    patient: incident.patient,
    encounter: incident.encounter,
    location: incident.location,
    department: incident.department,
    reporter: incident.reporter,
    assigned_to: incident.assignedTo,
    review: incident.review,
    created_at: incident.createdAt,
    updated_at: incident.updatedAt,
  };
}

export async function reportIncident(
  hospitalId: string,
  input: ReportIncidentInput,
  actor: { userId: string; modShiftId?: string | null; branchId?: string | null },
) {
  const incidentNo = await getNextSequenceNumber(hospitalId, 'incident');

  return await prisma.$transaction(async (tx: any) => {
    const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();

    const incident = await tx.incident.create({
      data: {
        hospitalId,
        branchId: actor.branchId || null,
        incidentNo,
        incidentType: input.incidentType,
        harmLevel: input.harmLevel,
        description: input.description,
        occurredAt,
        locationId: input.locationId || null,
        departmentId: input.departmentId || null,
        patientId: input.patientId || null,
        encounterId: input.encounterId || null,
        immediateAction: input.immediateAction || null,
        informed: input.informed || [],
        reportedBy: actor.userId,
        status: 'reported',
        modShiftId: actor.modShiftId ?? null,
      },
      include: {
        location: { select: { id: true, name: true } },
        patient: { select: { id: true, fullName: true, patientNo: true } },
      },
    });

    // Write to MOD log
    await writeModLog(
      {
        hospitalId,
        branchId: actor.branchId,
        modShiftId: actor.modShiftId ?? null,
        entryType: 'incident',
        linkedType: 'incident',
        linkedId: incident.id,
        patientId: input.patientId || null,
        encounterId: input.encounterId || null,
        locationId: input.locationId || null,
        title: `Incident Reported: ${input.incidentType.replace('_', ' ').toUpperCase()} (${input.harmLevel})`,
        description: `Incident #${incidentNo} reported by MOD. Type: ${input.incidentType}, Harm: ${input.harmLevel}. Summary: ${input.description}`,
        details: {
          incidentNo,
          incidentType: input.incidentType,
          harmLevel: input.harmLevel,
          immediateAction: input.immediateAction || null,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.incident_reported',
      module: 'mod',
      entityId: incident.id,
      newValues: { incidentNo, incidentType: input.incidentType, harmLevel: input.harmLevel },
    });

    invalidateDashboardCache(hospitalId);
    return incident;
  });
}

export async function escalateIncident(
  hospitalId: string,
  incidentId: string,
  input: EscalateIncidentInput,
  actor: { userId: string; modShiftId?: string | null },
) {
  return await prisma.$transaction(async (tx: any) => {
    const existing = await tx.incident.findFirstOrThrow({
      where: { id: incidentId, hospitalId, incidentType: { not: 'complaint' } },
    });

    const updated = await tx.incident.update({
      where: { id: incidentId },
      data: {
        escalatedTo: input.escalateTo,
        status: 'under_review',
      },
    });

    // Write to MOD log
    await writeModLog(
      {
        hospitalId,
        modShiftId: actor.modShiftId ?? null,
        entryType: 'incident',
        linkedType: 'incident',
        linkedId: existing.id,
        title: `Incident Escalated: #${existing.incidentNo} to ${input.escalateTo}`,
        description: `MOD escalated incident #${existing.incidentNo} (${existing.incidentType}) to ${input.escalateTo}. Reason: ${input.reason}`,
        outcome: 'escalated',
        details: {
          incidentNo: existing.incidentNo,
          incidentType: existing.incidentType,
          escalatedTo: input.escalateTo,
          reason: input.reason,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.incident_escalated',
      module: 'mod',
      entityId: existing.id,
      newValues: { escalatedTo: input.escalateTo, reason: input.reason },
    });

    invalidateDashboardCache(hospitalId);
    return updated;
  });
}

export async function closeIncident(
  hospitalId: string,
  incidentId: string,
  input: CloseIncidentInput,
  actor: { userId: string; modShiftId?: string | null },
) {
  return await prisma.$transaction(async (tx: any) => {
    const existing = await tx.incident.findFirstOrThrow({
      where: { id: incidentId, hospitalId, incidentType: { not: 'complaint' } },
    });

    const currentReview = (existing.review as any) || {};
    const updatedReview = {
      ...currentReview,
      review_notes: input.reviewNotes,
      preventive_action: input.preventiveAction || null,
      closed_by: actor.userId,
      closed_at: new Date().toISOString(),
    };

    const updated = await tx.incident.update({
      where: { id: incidentId },
      data: {
        status: input.status,
        review: updatedReview,
      },
    });

    // Write to MOD log
    await writeModLog(
      {
        hospitalId,
        modShiftId: actor.modShiftId ?? null,
        entryType: 'incident',
        linkedType: 'incident',
        linkedId: existing.id,
        title: `Incident Closed: #${existing.incidentNo}`,
        description: `MOD closed incident #${existing.incidentNo} (${existing.incidentType}). Notes: ${input.reviewNotes}`,
        outcome: input.status,
        details: {
          incidentNo: existing.incidentNo,
          incidentType: existing.incidentType,
          reviewNotes: input.reviewNotes,
          preventiveAction: input.preventiveAction || null,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.incident_closed',
      module: 'mod',
      entityId: existing.id,
      newValues: { status: input.status, reviewNotes: input.reviewNotes },
    });

    invalidateDashboardCache(hospitalId);
    return updated;
  });
}
