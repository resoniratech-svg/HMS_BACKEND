import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { writeModLog } from '../../core/mod-log.service';
import { getNextSequenceNumber } from '../../common/numbering';
import { invalidateDashboardCache } from '../dashboard/dashboard.service';
import {
  ListComplaintsQuery,
  RegisterComplaintInput,
  ResolveComplaintInput,
  EscalateComplaintInput,
} from './complaints.schemas';

export async function listComplaints(
  hospitalId: string,
  query: ListComplaintsQuery,
  branchId?: string | null,
) {
  const where: any = {
    hospitalId,
    incidentType: 'complaint',
  };

  if (branchId) {
    where.OR = [{ branchId }, { branchId: null }];
  }

  if (query.status && query.status !== 'all') {
    where.status = query.status;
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

  // Client-side filtering on complaint json fields if supplied
  let filtered = items;
  if (query.category) {
    filtered = filtered.filter((i) => (i.complaint as any)?.category === query.category);
  }
  if (query.urgency) {
    filtered = filtered.filter((i) => (i.complaint as any)?.urgency === query.urgency);
  }
  if (query.channel) {
    filtered = filtered.filter((i) => (i.complaint as any)?.channel === query.channel);
  }

  return {
    items: filtered.map((c) => ({
      id: c.id,
      incident_no: c.incidentNo,
      status: c.status,
      occurred_at: c.occurredAt,
      description: c.description,
      immediate_action: c.immediateAction,
      escalated_to: c.escalatedTo,
      patient: c.patient,
      location: c.location,
      department: c.department,
      reporter: c.reporter,
      assigned_to: c.assignedTo,
      complaint_details: c.complaint,
      created_at: c.createdAt,
    })),
    total: filtered.length !== items.length ? filtered.length : total,
    page,
    limit,
    total_pages: Math.ceil((filtered.length !== items.length ? filtered.length : total) / limit),
  };
}

export async function getComplaintById(hospitalId: string, complaintId: string) {
  const complaint = await prisma.incident.findFirstOrThrow({
    where: { id: complaintId, hospitalId, incidentType: 'complaint' },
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
    id: complaint.id,
    incident_no: complaint.incidentNo,
    status: complaint.status,
    occurred_at: complaint.occurredAt,
    description: complaint.description,
    immediate_action: complaint.immediateAction,
    escalated_to: complaint.escalatedTo,
    patient: complaint.patient,
    encounter: complaint.encounter,
    location: complaint.location,
    department: complaint.department,
    reporter: complaint.reporter,
    assigned_to: complaint.assignedTo,
    complaint_details: complaint.complaint,
    review: complaint.review,
    created_at: complaint.createdAt,
    updated_at: complaint.updatedAt,
  };
}

export async function registerComplaint(
  hospitalId: string,
  input: RegisterComplaintInput,
  actor: { userId: string; modShiftId?: string | null; branchId?: string | null },
) {
  const incidentNo = await getNextSequenceNumber(hospitalId, 'incident');

  return await prisma.$transaction(async (tx: any) => {
    const complaintData = {
      complainant_type: input.complainantType,
      name: input.complainantName,
      contact: input.contact || null,
      category: input.category,
      channel: input.channel,
      urgency: input.urgency,
      assigned_owner_user_id: input.assignedOwnerUserId || null,
      response_given: null,
      satisfied: 'unknown',
      resolved_at: null,
    };

    const incident = await tx.incident.create({
      data: {
        hospitalId,
        branchId: actor.branchId || null,
        incidentNo,
        incidentType: 'complaint',
        patientId: input.patientId || null,
        encounterId: input.encounterId || null,
        locationId: input.locationId || null,
        departmentId: input.departmentId || null,
        occurredAt: new Date(),
        description: input.description,
        harmLevel: 'none',
        immediateAction: input.immediateAction || null,
        reportedBy: actor.userId,
        status: 'reported',
        modShiftId: actor.modShiftId ?? null,
        assignedToId: input.assignedOwnerUserId || null,
        complaint: complaintData,
      },
      include: {
        patient: { select: { id: true, fullName: true, patientNo: true } },
        location: { select: { id: true, name: true } },
      },
    });

    // Write to MOD log
    await writeModLog(
      {
        hospitalId,
        branchId: actor.branchId,
        modShiftId: actor.modShiftId ?? null,
        entryType: 'complaint',
        linkedType: 'incident',
        linkedId: incident.id,
        patientId: input.patientId || null,
        encounterId: input.encounterId || null,
        locationId: input.locationId || null,
        title: `Complaint Registered: ${input.category} (${input.urgency})`,
        description: `Complaint #${incidentNo} by ${input.complainantName} (${input.complainantType}): ${input.description}`,
        details: {
          incidentNo,
          category: input.category,
          channel: input.channel,
          urgency: input.urgency,
          complainant: input.complainantName,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.complaint_registered',
      module: 'mod',
      entityId: incident.id,
      newValues: { incidentNo, category: input.category, urgency: input.urgency },
    });

    invalidateDashboardCache(hospitalId);
    return incident;
  });
}

export async function resolveComplaint(
  hospitalId: string,
  complaintId: string,
  input: ResolveComplaintInput,
  actor: { userId: string; modShiftId?: string | null },
) {
  return await prisma.$transaction(async (tx: any) => {
    const existing = await tx.incident.findFirstOrThrow({
      where: { id: complaintId, hospitalId, incidentType: 'complaint' },
    });

    const now = new Date();
    const currentComplaint = (existing.complaint as any) || {};

    const updatedComplaintJson = {
      ...currentComplaint,
      response_given: input.responseGiven,
      satisfied: input.satisfied,
      resolved_at: now.toISOString(),
      resolved_by: actor.userId,
    };

    const updated = await tx.incident.update({
      where: { id: complaintId },
      data: {
        status: input.status,
        complaint: updatedComplaintJson,
      },
    });

    // Write to MOD log
    await writeModLog(
      {
        hospitalId,
        modShiftId: actor.modShiftId ?? null,
        entryType: 'complaint',
        linkedType: 'incident',
        linkedId: existing.id,
        title: `Complaint Resolved: #${existing.incidentNo}`,
        description: `MOD resolved complaint #${existing.incidentNo}. Response: ${input.responseGiven}. Complainant satisfied: ${input.satisfied}`,
        outcome: input.status,
        details: {
          incidentNo: existing.incidentNo,
          responseGiven: input.responseGiven,
          satisfied: input.satisfied,
          status: input.status,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: `hospital.mod.complaint_${input.status}`,
      module: 'mod',
      entityId: existing.id,
      oldValues: { status: existing.status },
      newValues: { status: input.status, satisfied: input.satisfied },
    });

    invalidateDashboardCache(hospitalId);
    return updated;
  });
}

export async function escalateComplaint(
  hospitalId: string,
  complaintId: string,
  input: EscalateComplaintInput,
  actor: { userId: string; modShiftId?: string | null },
) {
  return await prisma.$transaction(async (tx: any) => {
    const existing = await tx.incident.findFirstOrThrow({
      where: { id: complaintId, hospitalId, incidentType: 'complaint' },
    });

    const updated = await tx.incident.update({
      where: { id: complaintId },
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
        entryType: 'complaint',
        linkedType: 'incident',
        linkedId: existing.id,
        title: `Complaint Escalated: #${existing.incidentNo} to ${input.escalateTo}`,
        description: `MOD escalated complaint #${existing.incidentNo} to ${input.escalateTo}. Reason: ${input.reason}`,
        outcome: 'escalated',
        details: {
          incidentNo: existing.incidentNo,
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
      action: 'hospital.mod.complaint_escalated',
      module: 'mod',
      entityId: existing.id,
      newValues: { escalatedTo: input.escalateTo, reason: input.reason },
    });

    invalidateDashboardCache(hospitalId);
    return updated;
  });
}
