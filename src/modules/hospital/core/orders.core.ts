import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { getNextSequenceNumber } from '../common/numbering';
import { sanitizeOrderForReceptionist, sanitizeOrdersForReceptionist } from '../common/clinicalShield';
import { onLabOrderReleased, calculateTatDueAt } from '../lab/common/orderReleaseHook';
import { onRadiologyOrderReleased, calculateRadiologyTatDueAt } from '../radiology/common/orderReleaseHook';

export interface CreateServiceOrderInput {
  encounterId: string;
  patientId: string;
  orderType: 'lab' | 'radiology' | 'procedure';
  serviceCode: string;
  serviceName: string;
  priority?: 'routine' | 'urgent' | 'stat';
  orderedBy?: string | null;
  outsideDoctor?: Record<string, any> | null;
  clinical?: Record<string, any>;
  chargeId?: string | null;
}

/**
 * Creates a diagnostic or procedure order
 * Enforces Rule 11: IPD/Emergency orders release immediately (deferred payment)
 */
export async function createServiceOrderCore(
  hospitalId: string,
  input: CreateServiceOrderInput,
  actorId?: string,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: input.encounterId, hospitalId },
  });

  const orderNo = await getNextSequenceNumber(hospitalId, 'order');

  // Check if automatic release applies (IPD, Emergency, or credit)
  const isAutoRelease =
    encounter.encounterType === 'ipd' ||
    encounter.encounterType === 'emergency' ||
    (encounter.payer as any)?.type === 'corporate';

  const paymentStatus = isAutoRelease ? 'deferred' : 'unpaid';
  const status = isAutoRelease ? 'released' : 'placed';
  const releasedAt = isAutoRelease ? new Date() : null;
  const labStatus = input.orderType === 'lab' ? (isAutoRelease ? 'to_collect' : 'awaiting_payment') : null;
  const radStatus = input.orderType === 'radiology' ? (isAutoRelease ? 'to_schedule' : 'awaiting_payment') : null;

  let tatDueAt: Date | null = null;
  if (isAutoRelease && releasedAt) {
    if (input.orderType === 'lab') {
      tatDueAt = await calculateTatDueAt(hospitalId, input.serviceCode, input.priority ?? 'routine', releasedAt);
    } else if (input.orderType === 'radiology') {
      tatDueAt = await calculateRadiologyTatDueAt(hospitalId, input.serviceCode, input.priority ?? 'routine', releasedAt);
    }
  }

  const order = await prisma.serviceOrder.create({
    data: {
      hospitalId,
      encounterId: input.encounterId,
      patientId: input.patientId,
      orderNo,
      orderType: input.orderType,
      serviceCode: input.serviceCode,
      serviceName: input.serviceName,
      priority: input.priority ?? 'routine',
      orderedBy: input.orderedBy ?? null,
      outsideDoctor: input.outsideDoctor ?? undefined,
      paymentStatus,
      releasedAt,
      status,
      labStatus,
      radStatus,
      tatDueAt,
      clinical: input.clinical ?? {},
      chargeId: input.chargeId ?? null,
      createdBy: actorId ?? null,
    },
  });

  if (input.orderType === 'lab' && isAutoRelease) {
    await onLabOrderReleased(prisma, hospitalId, order, actorId);
  } else if (input.orderType === 'radiology' && isAutoRelease) {
    await onRadiologyOrderReleased(prisma, hospitalId, order, actorId);
  }

  await audit({
    userId: actorId ?? 'system',
    hospitalId,
    action: 'hospital.order.created',
    module: input.orderType,
    entityId: order.id,
    newValues: {
      orderNo: order.orderNo,
      type: order.orderType,
      serviceCode: order.serviceCode,
      status: order.status,
    },
  });

  return order;
}

/**
 * Releases orders upon successful payment (Rule 11)
 */
export async function releaseOrdersOnPaymentCore(
  hospitalId: string,
  encounterId: string,
  orderIds: string[],
  actorId?: string,
) {
  const now = new Date();

  await prisma.serviceOrder.updateMany({
    where: {
      id: { in: orderIds },
      hospitalId,
      encounterId,
      status: 'placed',
    },
    data: {
      paymentStatus: 'paid',
      status: 'released',
      releasedAt: now,
    },
  });

  // Lab release hook for OPD orders transitioning to paid
  const releasedLabOrders = await prisma.serviceOrder.findMany({
    where: {
      id: { in: orderIds },
      hospitalId,
      orderType: 'lab',
    },
  });

  for (const labOrder of releasedLabOrders) {
    await onLabOrderReleased(prisma, hospitalId, labOrder, actorId);
  }

  // Radiology release hook for OPD orders transitioning to paid
  const releasedRadOrders = await prisma.serviceOrder.findMany({
    where: {
      id: { in: orderIds },
      hospitalId,
      orderType: 'radiology',
    },
  });

  for (const radOrder of releasedRadOrders) {
    await onRadiologyOrderReleased(prisma, hospitalId, radOrder, actorId);
  }

  await audit({
    userId: actorId ?? 'system',
    hospitalId,
    action: 'hospital.orders.released',
    module: 'billing',
    entityId: encounterId,
    newValues: { orderIds, releasedAt: now },
  });

  return { releasedCount: orderIds.length };
}

/**
 * Lists orders for an encounter with clinical shield protection for receptionists (Rule 2)
 */
export async function listOrdersForEncounterCore(
  hospitalId: string,
  encounterId: string,
  options?: { forReceptionist?: boolean; paymentStatus?: string },
) {
  const where: any = { hospitalId, encounterId };
  if (options?.paymentStatus) {
    where.paymentStatus = options.paymentStatus;
  }

  const orders = await prisma.serviceOrder.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      doctor: { select: { id: true, name: true, employeeCode: true } },
    },
  });

  if (options?.forReceptionist) {
    return sanitizeOrdersForReceptionist(orders);
  }

  return orders;
}
