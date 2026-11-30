import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import {
  CreateOrderInput,
  BulkOrdersInput,
  CriticalAckInput,
  ReviewResultInput,
  SaveOrderSetInput,
  ConsultReplyInput,
} from './orders.schemas';

/**
 * Maps service order types to valid charges source_type enum values.
 */
function mapOrderTypeToChargeSourceType(orderType: string): string {
  switch (orderType) {
    case 'lab':
      return 'lab';
    case 'radiology':
      return 'radiology';
    case 'procedure':
      return 'procedure';
    case 'nursing_task':
      return 'nursing';
    case 'consult':
      return 'consultation';
    case 'blood':
      return 'misc';
    case 'diet':
      return 'misc';
    default:
      return 'misc';
  }
}

/**
 * Places a single diagnostic or clinical order.
 */
export async function placeSingleOrder(
  hospitalId: string,
  userId: string,
  input: CreateOrderInput,
) {
  let patientId = input.patientId;
  if (!patientId) {
    const enc = await prisma.encounter.findFirst({
      where: { id: input.encounterId, hospitalId },
      select: { patientId: true, encounterType: true, payer: true },
    });
    if (!enc) throw new Error('ENCOUNTER_NOT_FOUND');
    patientId = enc.patientId;
  }

  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: input.encounterId, hospitalId },
  });

  const orderNo = await getNextSequenceNumber(hospitalId, 'order');

  const isAutoRelease =
    encounter.encounterType === 'ipd' ||
    encounter.encounterType === 'emergency' ||
    (encounter.payer as any)?.type === 'corporate' ||
    (encounter.payer as any)?.type === 'tpa';

  const paymentStatus = isAutoRelease ? 'deferred' : 'unpaid';
  const status = isAutoRelease ? 'released' : 'placed';
  const releasedAt = isAutoRelease ? new Date() : null;

  return prisma.$transaction(async (tx) => {
    // 1. Optionally post charge if rate specified or found in price items
    let chargeId: string | null = null;
    if (input.rate !== undefined && input.rate > 0) {
      const chargeSourceType = mapOrderTypeToChargeSourceType(input.orderType);
      const charge = await tx.charge.create({
        data: {
          hospitalId,
          encounterId: input.encounterId,
          patientId: patientId!,
          sourceType: chargeSourceType,
          serviceCode: input.serviceCode,
          serviceName: input.serviceName,
          serviceDate: new Date(),
          qty: 1,
          rate: input.rate,
          gross: input.rate,
          discount: 0,
          net: input.rate,
          patientShare: input.rate,
          payerShare: 0,
          status: 'unbilled',
          postedBy: userId,
        },
      });
      chargeId = charge.id;
    }

    // 2. Create service order
    const order = await tx.serviceOrder.create({
      data: {
        hospitalId,
        encounterId: input.encounterId,
        patientId: patientId!,
        orderNo,
        orderType: input.orderType,
        serviceCode: input.serviceCode,
        serviceName: input.serviceName,
        priority: input.priority ?? 'routine',
        orderedBy: userId,
        paymentStatus,
        releasedAt,
        status,
        clinicalQuestion: input.clinicalQuestion ?? null,
        consultToUserId: input.consultToUserId ?? null,
        consultSpeciality: input.consultSpeciality ?? null,
        details: (input.details as any) || {},
        chargeId,
        createdBy: userId,
      },
      include: {
        doctor: { select: { id: true, name: true } },
        consultToUser: { select: { id: true, name: true } },
      },
    });

    if (input.orderType === 'consult' && input.consultToUserId) {
      const priority = input.priority ?? 'routine';
      await tx.alert.create({
        data: {
          hospitalId,
          patientId: patientId!,
          encounterId: input.encounterId,
          alertType: 'consult_requested',
          level: priority === 'stat' ? 2 : 1,
          message: `${priority.toUpperCase()} Consult Requested: ${input.serviceName} for ${encounter.encounterNo}`,
          sourceType: 'service_order',
          sourceId: order.id,
          toUserId: input.consultToUserId,
          ackDueAt: new Date(Date.now() + (priority === 'stat' ? 60 : 360) * 60 * 1000),
          status: 'open',
        },
      });
    }

    await audit({
      userId,
      hospitalId,
      action: 'service_order.created',
      module: input.orderType,
      entityId: order.id,
      newValues: { orderNo: order.orderNo, type: order.orderType, priority: order.priority },
    });

    return order;
  });
}

/**
 * Places multiple diagnostic or clinical orders in a single request.
 */
export async function placeBulkOrders(
  hospitalId: string,
  userId: string,
  input: BulkOrdersInput,
) {
  const placedOrders = [];
  for (const item of input.orders) {
    const order = await placeSingleOrder(hospitalId, userId, {
      ...item,
      encounterId: input.encounterId,
      patientId: input.patientId,
    });
    placedOrders.push(order);
  }
  return placedOrders;
}

/**
 * List orders for an encounter with rich doctor metadata.
 */
export async function listEncounterOrders(
  hospitalId: string,
  encounterId: string,
  filters: { orderType?: string; status?: string; resultStatus?: string; isCritical?: boolean },
) {
  const where: any = { hospitalId, encounterId };
  if (filters.orderType) where.orderType = filters.orderType;
  if (filters.status) where.status = filters.status;
  if (filters.resultStatus) where.resultStatus = filters.resultStatus;
  if (filters.isCritical !== undefined) where.isCritical = filters.isCritical;

  return prisma.serviceOrder.findMany({
    where,
    orderBy: [{ isCritical: 'desc' }, { createdAt: 'desc' }],
    include: {
      doctor: { select: { id: true, name: true } },
      consultToUser: { select: { id: true, name: true } },
      criticalAckUser: { select: { id: true, name: true } },
      reviewedByUser: { select: { id: true, name: true } },
      consultReplyNote: { select: { id: true, noteType: true, writtenAt: true, status: true } },
    },
  });
}

/**
 * Get single order details.
 */
export async function getOrderById(hospitalId: string, orderId: string) {
  const order = await prisma.serviceOrder.findFirst({
    where: { id: orderId, hospitalId },
    include: {
      doctor: { select: { id: true, name: true } },
      consultToUser: { select: { id: true, name: true } },
      criticalAckUser: { select: { id: true, name: true } },
      reviewedByUser: { select: { id: true, name: true } },
      consultReplyNote: true,
      patient: { select: { id: true, patientNo: true, fullName: true, dob: true, gender: true } },
      encounter: { select: { id: true, encounterNo: true, encounterType: true } },
    },
  });

  if (!order) throw new Error('ORDER_NOT_FOUND');
  return order;
}

/**
 * Explicit acknowledgement of a critical test result.
 */
export async function acknowledgeCriticalResult(
  hospitalId: string,
  orderId: string,
  userId: string,
  input: CriticalAckInput,
) {
  const order = await prisma.serviceOrder.findFirst({
    where: { id: orderId, hospitalId },
  });

  if (!order) throw new Error('ORDER_NOT_FOUND');
  if (!order.isCritical) throw new Error('ORDER_NOT_CRITICAL');

  const now = new Date();

  const updated = await prisma.serviceOrder.update({
    where: { id: orderId },
    data: {
      criticalAckBy: userId,
      criticalAckAt: now,
    },
    include: {
      criticalAckUser: { select: { id: true, name: true } },
    },
  });

  // Acknowledge open critical alert if any
  await prisma.alert.updateMany({
    where: { hospitalId, sourceType: 'service_order', sourceId: orderId, status: 'open' },
    data: { status: 'acknowledged', acknowledgedBy: userId, acknowledgedAt: now, actionNote: input.comment ?? 'Critical result acknowledged by doctor' },
  });

  await audit({
    userId,
    hospitalId,
    action: 'service_order.critical_acknowledged',
    module: order.orderType,
    entityId: orderId,
    newValues: { criticalAckBy: userId, criticalAckAt: now, comment: input.comment },
  });

  return updated;
}

/**
 * Doctor marks result reviewed with optional comment.
 */
export async function reviewResult(
  hospitalId: string,
  orderId: string,
  userId: string,
  input: ReviewResultInput,
) {
  const order = await prisma.serviceOrder.findFirst({
    where: { id: orderId, hospitalId },
  });

  if (!order) throw new Error('ORDER_NOT_FOUND');

  const now = new Date();

  const updated = await prisma.serviceOrder.update({
    where: { id: orderId },
    data: {
      reviewedBy: userId,
      reviewedAt: now,
      reviewComment: input.comment ?? null,
    },
    include: {
      reviewedByUser: { select: { id: true, name: true } },
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'service_order.reviewed',
    module: order.orderType,
    entityId: orderId,
    newValues: { reviewedBy: userId, reviewedAt: now, comment: input.comment },
  });

  return updated;
}

/**
 * Specialist answers a consult request by submitting a consult reply note.
 */
export async function replyToConsult(
  hospitalId: string,
  orderId: string,
  userId: string,
  userRole: string,
  input: ConsultReplyInput,
) {
  const order = await prisma.serviceOrder.findFirst({
    where: { id: orderId, hospitalId },
  });

  if (!order) throw new Error('ORDER_NOT_FOUND');
  if (order.orderType !== 'consult') throw new Error('NOT_A_CONSULT_ORDER');

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    // 1. Create a consult_reply clinical note
    const replyNote = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: order.patientId,
        encounterId: order.encounterId,
        noteType: 'consult_reply',
        content: input.content as any,
        freeText: input.freeText ?? null,
        authorId: userId,
        authorRole: userRole,
        writtenAt: now,
        appliesAt: now,
        status: 'signed',
        signedAt: now,
      },
    });

    // 2. Link reply note back to service order and mark completed
    const updatedOrder = await tx.serviceOrder.update({
      where: { id: orderId },
      data: {
        consultReplyNoteId: replyNote.id,
        status: 'completed',
        resultStatus: 'final',
        resultReadyAt: now,
        reviewedBy: userId,
        reviewedAt: now,
      },
      include: {
        consultReplyNote: true,
      },
    });

    // 3. Close open consult alert if any
    await tx.alert.updateMany({
      where: { hospitalId, sourceType: 'service_order', sourceId: orderId, status: 'open' },
      data: { status: 'acknowledged', acknowledgedBy: userId, acknowledgedAt: now, actionNote: 'Consult answered' },
    });

    await audit({
      userId,
      hospitalId,
      action: 'service_order.consult_answered',
      module: 'consult',
      entityId: orderId,
      newValues: { consultReplyNoteId: replyNote.id },
    });

    return {
      order: updatedOrder,
      replyNote,
    };
  });
}

/**
 * Lists consult orders waiting for response.
 */
export async function listPendingConsults(hospitalId: string, userId: string) {
  return prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      orderType: 'consult',
      status: { in: ['placed', 'released'] },
      OR: [{ consultToUserId: userId }, { consultToUserId: null }],
    },
    orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
    include: {
      doctor: { select: { id: true, name: true } },
      patient: { select: { id: true, patientNo: true, fullName: true, gender: true, dob: true } },
      encounter: { select: { id: true, encounterNo: true, encounterType: true } },
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// ORDER SETS / PACKAGES (FAVOURITES)
// ─────────────────────────────────────────────────────────────────────────────

export async function saveOrderSet(
  hospitalId: string,
  userId: string,
  input: SaveOrderSetInput,
) {
  return prisma.favourite.create({
    data: {
      hospitalId,
      ownerUserId: userId,
      kind: 'order_set',
      name: input.name,
      content: { items: input.items } as any,
      shared: input.shared ?? false,
    },
  });
}

export async function listOrderSets(hospitalId: string, userId: string) {
  return prisma.favourite.findMany({
    where: {
      hospitalId,
      kind: 'order_set',
      OR: [{ ownerUserId: userId }, { shared: true }],
    },
    orderBy: { name: 'asc' },
  });
}

export async function deleteOrderSet(hospitalId: string, orderSetId: string, userId: string) {
  const existing = await prisma.favourite.findFirst({
    where: { id: orderSetId, hospitalId, kind: 'order_set', ownerUserId: userId },
  });

  if (!existing) throw new Error('ORDER_SET_NOT_FOUND');

  await prisma.favourite.delete({ where: { id: orderSetId } });
  return { success: true, message: 'Order set deleted' };
}

export async function applyOrderSet(
  hospitalId: string,
  encounterId: string,
  orderSetId: string,
  userId: string,
) {
  const orderSet = await prisma.favourite.findFirst({
    where: {
      id: orderSetId,
      hospitalId,
      kind: 'order_set',
      OR: [{ ownerUserId: userId }, { shared: true }],
    },
  });

  if (!orderSet) throw new Error('ORDER_SET_NOT_FOUND');

  const items = ((orderSet.content as any)?.items as any[]) || [];
  if (items.length === 0) throw new Error('ORDER_SET_EMPTY');

  return placeBulkOrders(hospitalId, userId, {
    encounterId,
    orders: items,
  });
}
