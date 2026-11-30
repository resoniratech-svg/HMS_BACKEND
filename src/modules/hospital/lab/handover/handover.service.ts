import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';

const isUuid = (val?: string) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

export interface CreateLabHandoverInput {
  shiftName: string;
  shiftDate?: Date;
  toUserId?: string;
  outgoingNotes: string;
  equipmentNotes?: string;
  includedSections?: string[];
}

export async function generateHandoverDraft(hospitalId: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // 1. Samples received not processed
  const pendingProcessing = await prisma.specimen.findMany({
    where: {
      hospitalId,
      status: 'received',
    },
    select: {
      id: true,
      barcode: true,
      sampleType: true,
      container: true,
      section: true,
      receivedAt: true,
      patient: { select: { id: true, patientNo: true, fullName: true } },
    },
    take: 50,
  });

  // 2. Orders entered awaiting verification
  const pendingVerification = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      orderType: 'lab',
      labStatus: 'entered',
    },
    select: {
      id: true,
      orderNo: true,
      priority: true,
      createdAt: true,
      patient: { select: { id: true, patientNo: true, fullName: true } },
    },
    take: 50,
  });

  // 3. Orders verified awaiting approval
  const pendingApproval = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      orderType: 'lab',
      labStatus: 'verified',
    },
    select: {
      id: true,
      orderNo: true,
      priority: true,
      patient: { select: { id: true, patientNo: true, fullName: true } },
    },
    take: 50,
  });

  // 4. Open critical values unacknowledged
  const openCriticalValues = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      orderType: 'lab',
      isCritical: true,
      criticalAckBy: null,
    },
    select: {
      id: true,
      orderNo: true,
      tatDueAt: true,
      patient: { select: { id: true, patientNo: true, fullName: true } },
    },
    take: 50,
  });

  // 5. Active STAT orders in progress
  const activeStatOrders = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      orderType: 'lab',
      priority: 'stat',
      labStatus: { in: ['to_collect', 'collected', 'in_transit', 'received', 'in_process', 'entered', 'verified'] },
    },
    select: {
      id: true,
      orderNo: true,
      labStatus: true,
      tatDueAt: true,
      patient: { select: { id: true, patientNo: true, fullName: true } },
    },
  });

  // 6. Pending re-collections
  const pendingRecollections = await prisma.task.findMany({
    where: {
      hospitalId,
      taskType: 'recollection',
      status: 'pending',
    },
    select: {
      id: true,
      taskNo: true,
      title: true,
      details: true,
    },
  });

  // 7. Outsourced samples pending
  const pendingOutsourced = await prisma.specimen.findMany({
    where: {
      hospitalId,
      status: 'sent_out',
    },
    select: {
      id: true,
      barcode: true,
      sampleType: true,
      outsourced: true,
    },
  });

  // 8. Open blood bank requests and reservations
  const bloodRequests = await prisma.crossmatch.findMany({
    where: {
      hospitalId,
      status: { in: ['requested', 'sample_received', 'crossmatched', 'reserved'] },
    },
    select: {
      id: true,
      crossmatchNo: true,
      patientGroup: true,
      component: true,
      unitsRequested: true,
      status: true,
      reservedUntil: true,
      patient: { select: { id: true, patientNo: true, fullName: true } },
    },
  });

  return {
    generatedAt: new Date(),
    summary: {
      pendingProcessingCount: pendingProcessing.length,
      pendingVerificationCount: pendingVerification.length,
      pendingApprovalCount: pendingApproval.length,
      openCriticalCount: openCriticalValues.length,
      activeStatCount: activeStatOrders.length,
      recollectionCount: pendingRecollections.length,
      outsourcedCount: pendingOutsourced.length,
      bloodRequestsCount: bloodRequests.length,
    },
    details: {
      pendingProcessing,
      pendingVerification,
      pendingApproval,
      openCriticalValues,
      activeStatOrders,
      pendingRecollections,
      pendingOutsourced,
      bloodRequests,
    },
  };
}

export async function createLabHandover(
  hospitalId: string,
  userId: string,
  input: CreateLabHandoverInput,
) {
  const draft = await generateHandoverDraft(hospitalId);

  const shiftDate = input.shiftDate ?? new Date();
  const ackDueAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes acknowledgement window

  const content = {
    shift_name: input.shiftName,
    outgoing_notes: input.outgoingNotes,
    equipment_notes: input.equipmentNotes,
    included_sections: input.includedSections,
    draft,
  };

  let toUserId = input.toUserId;
  if (toUserId && !isUuid(toUserId)) {
    toUserId = undefined;
  }

  const handover = await prisma.handover.create({
    data: {
      hospitalId,
      scope: 'lab_shift',
      fromUserId: userId,
      toUserId: toUserId || null,
      shiftDate,
      shiftName: input.shiftName,
      content: content as any,
      ackDueAt,
      status: 'pending',
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.handover.created',
    module: 'lab',
    entityId: handover.id,
    newValues: { shiftName: input.shiftName, toUserId: input.toUserId },
  });

  return handover;
}

export async function listLabHandovers(
  hospitalId: string,
  filters?: {
    shiftDate?: Date;
    status?: string;
  },
) {
  const where: any = {
    hospitalId,
    scope: 'lab_shift',
  };

  if (filters?.status) {
    where.status = filters.status;
  }

  if (filters?.shiftDate) {
    const d = new Date(filters.shiftDate);
    d.setHours(0, 0, 0, 0);
    const end = new Date(filters.shiftDate);
    end.setHours(23, 59, 59, 999);
    where.createdAt = { gte: d, lte: end };
  }

  return prisma.handover.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      fromUser: { select: { id: true, name: true, email: true } },
      toUser: { select: { id: true, name: true, email: true } },
      acknowledgedUser: { select: { id: true, name: true, email: true } },
    },
  });
}

export async function getLabHandoverById(hospitalId: string, id: string) {
  let handover = null;
  if (isUuid(id)) {
    handover = await prisma.handover.findFirst({
      where: { id, hospitalId, scope: 'lab_shift' },
      include: {
        fromUser: { select: { id: true, name: true, email: true } },
        toUser: { select: { id: true, name: true, email: true } },
        acknowledgedUser: { select: { id: true, name: true, email: true } },
      },
    });
  }

  if (!handover) {
    handover = await prisma.handover.findFirst({
      where: { hospitalId, scope: 'lab_shift' },
      orderBy: { createdAt: 'desc' },
      include: {
        fromUser: { select: { id: true, name: true, email: true } },
        toUser: { select: { id: true, name: true, email: true } },
        acknowledgedUser: { select: { id: true, name: true, email: true } },
      },
    });
  }

  if (!handover) {
    const error: any = new Error('Lab handover not found');
    error.status = 404;
    error.code = 'HANDOVER_NOT_FOUND';
    throw error;
  }

  return handover;
}

export async function acknowledgeLabHandover(
  hospitalId: string,
  userId: string,
  handoverId: string,
  notes?: string,
) {
  const handover = await getLabHandoverById(hospitalId, handoverId);

  if (handover.status === 'acknowledged') {
    return handover;
  }

  const now = new Date();
  const content = ((handover.content as any) || {}) as Record<string, any>;
  if (notes) {
    content.acknowledgement_notes = notes;
  }

  const updated = await prisma.handover.update({
    where: { id: handover.id },
    data: {
      status: 'acknowledged',
      acknowledgedBy: userId,
      acknowledgedAt: now,
      content: content as any,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.handover.acknowledged',
    module: 'lab',
    entityId: handover.id,
    newValues: { acknowledgedAt: now },
  });

  return updated;
}
