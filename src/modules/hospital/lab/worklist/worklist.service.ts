import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';

export interface WorklistQueryFilter {
  section?: string;
  status?: string;
  priority?: string;
  ward?: string;
  orderingDoctorId?: string;
  from?: Date;
  to?: Date;
  query?: string;
}

/**
 * Lists lab worklist orders matching criteria.
 * Maps orders with patient details, specimen accession numbers, and TAT status.
 */
export async function listWorklistOrders(hospitalId: string, filter: WorklistQueryFilter) {
  const where: any = {
    hospitalId,
    orderType: 'lab',
    status: { not: 'cancelled' },
  };

  if (filter.status) {
    where.labStatus = filter.status;
  }
  if (filter.priority) {
    where.priority = filter.priority;
  }
  if (filter.orderingDoctorId) {
    where.orderedBy = filter.orderingDoctorId;
  }
  if (filter.from || filter.to) {
    where.createdAt = {};
    if (filter.from) where.createdAt.gte = filter.from;
    if (filter.to) where.createdAt.lte = filter.to;
  }

  // Include relations
  const orders = await prisma.serviceOrder.findMany({
    where,
    orderBy: [
      { priority: 'desc' }, // stat > urgent > routine
      { createdAt: 'asc' },
    ],
    include: {
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
        },
      },
      encounter: {
        select: {
          id: true,
          encounterNo: true,
          encounterType: true,
          locations: {
            where: { status: 'occupied' },
            include: { bed: { select: { id: true, name: true, code: true } } },
            take: 1,
          },
        },
      },
      doctor: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    take: 200,
  });

  // Fetch specimen barcodes associated with these orders
  const orderIds = orders.map((o) => o.id);
  const specimens = await prisma.specimen.findMany({
    where: {
      hospitalId,
      orderIds: { hasSome: orderIds },
    },
    select: {
      id: true,
      barcode: true,
      status: true,
      orderIds: true,
      sampleType: true,
      container: true,
      section: true,
    },
  });

  const now = new Date();

  return orders
    .map((order) => {
      const relatedSpecimens = specimens.filter((s) => s.orderIds.includes(order.id));
      const sectionMatch = filter.section
        ? relatedSpecimens.some((s) => s.section === filter.section)
        : true;

      if (filter.section && !sectionMatch) return null;

      let wardName: string | null = null;
      if (order.encounter.locations.length > 0) {
        wardName = order.encounter.locations[0].bed.name;
      }

      if (filter.ward && wardName && !wardName.toLowerCase().includes(filter.ward.toLowerCase())) {
        return null;
      }

      if (filter.query) {
        const q = filter.query.toLowerCase().trim();
        const orderNoMatch = order.orderNo.toLowerCase().includes(q);
        const patientNameMatch = order.patient.fullName.toLowerCase().includes(q);
        const patientNoMatch = order.patient.patientNo.toLowerCase().includes(q);
        const serviceMatch = order.serviceName.toLowerCase().includes(q);
        if (!orderNoMatch && !patientNameMatch && !patientNoMatch && !serviceMatch) {
          return null;
        }
      }

      const isBreached = order.tatDueAt ? now > order.tatDueAt : false;
      const minutesRemaining = order.tatDueAt
        ? Math.round((order.tatDueAt.getTime() - now.getTime()) / (60 * 1000))
        : null;

      return {
        id: order.id,
        orderNo: order.orderNo,
        serviceCode: order.serviceCode,
        serviceName: order.serviceName,
        priority: order.priority,
        status: order.status,
        labStatus: order.labStatus ?? 'awaiting_payment',
        paymentStatus: order.paymentStatus,
        tatDueAt: order.tatDueAt,
        isTatBreached: isBreached,
        tatMinutesRemaining: minutesRemaining,
        restricted: order.restricted,
        createdAt: order.createdAt,
        patient: order.patient,
        encounter: {
          id: order.encounter.id,
          encounterNo: order.encounter.encounterNo,
          encounterType: order.encounter.encounterType,
          location: wardName,
        },
        orderedBy: order.doctor ? order.doctor.name : null,
        specimens: relatedSpecimens.map((s) => ({
          id: s.id,
          barcode: s.barcode,
          status: s.status,
          sampleType: s.sampleType,
          container: s.container,
          section: s.section,
        })),
      };
    })
    .filter(Boolean);
}

/**
 * Lists STAT (emergency) board items sorted strictly by urgency and elapsed time.
 */
export async function getStatBoard(hospitalId: string) {
  const statOrders = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      orderType: 'lab',
      priority: 'stat',
      labStatus: { notIn: ['approved', 'released', 'cancelled'] },
      status: { not: 'cancelled' },
    },
    orderBy: { createdAt: 'asc' },
    include: {
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
        },
      },
      encounter: {
        select: {
          id: true,
          encounterNo: true,
          encounterType: true,
        },
      },
    },
  });

  const now = new Date();

  return statOrders.map((o) => {
    const elapsedMinutes = Math.round((now.getTime() - o.createdAt.getTime()) / 60000);
    const isBreached = o.tatDueAt ? now > o.tatDueAt : false;

    return {
      id: o.id,
      orderNo: o.orderNo,
      serviceName: o.serviceName,
      labStatus: o.labStatus ?? 'to_collect',
      tatDueAt: o.tatDueAt,
      elapsedMinutes,
      isBreached,
      patient: o.patient,
      encounter: o.encounter,
    };
  });
}

/**
 * Gets detailed order record for lab staff.
 */
export async function getOrderLabView(hospitalId: string, orderId: string) {
  const order = await prisma.serviceOrder.findFirst({
    where: { id: orderId, hospitalId },
    include: {
      patient: true,
      encounter: true,
      doctor: { select: { id: true, name: true, profile: true } },
    },
  });

  if (!order) {
    const error: any = new Error('Service order not found');
    error.status = 404;
    error.code = 'ORDER_NOT_FOUND';
    throw error;
  }

  const specimens = await prisma.specimen.findMany({
    where: {
      hospitalId,
      orderIds: { has: orderId },
    },
  });

  return {
    order,
    specimens,
  };
}

/**
 * Cancels a lab order.
 * Only allowed if order is not already in-process or approved.
 */
export async function cancelLabOrder(
  hospitalId: string,
  userId: string,
  orderId: string,
  reason: string,
) {
  const order = await prisma.serviceOrder.findFirst({
    where: { id: orderId, hospitalId },
  });

  if (!order) {
    const error: any = new Error('Service order not found');
    error.status = 404;
    error.code = 'ORDER_NOT_FOUND';
    throw error;
  }

  if (['in_process', 'entered', 'verified', 'approved', 'released'].includes(order.labStatus || '')) {
    const error: any = new Error(`Cannot cancel order in status "${order.labStatus}"`);
    error.status = 409;
    error.code = 'INVALID_ORDER_STATUS';
    throw error;
  }

  const updated = await prisma.serviceOrder.update({
    where: { id: orderId },
    data: {
      status: 'cancelled',
      labStatus: 'cancelled',
      details: {
        ...((order.details as any) || {}),
        cancelReason: reason,
        cancelledBy: userId,
        cancelledAt: new Date().toISOString(),
      },
    },
  });

  // Clean up any uncollected / labelled specimens linked to this cancelled order
  const linkedSpecimens = await prisma.specimen.findMany({
    where: { hospitalId, orderIds: { has: orderId } },
  });

  for (const sp of linkedSpecimens) {
    const remainingOrderIds = sp.orderIds.filter((id) => id !== orderId);
    if (remainingOrderIds.length === 0) {
      if (sp.status === 'labelled' || sp.status === 'collected') {
        await prisma.specimen.update({
          where: { id: sp.id },
          data: {
            status: 'discarded',
            rejectReason: 'order_cancelled',
            rejectNote: `Linked order ${order.orderNo} was cancelled: ${reason}`,
          },
        });
      }
    } else {
      await prisma.specimen.update({
        where: { id: sp.id },
        data: { orderIds: remainingOrderIds },
      });
    }
  }

  await audit({
    userId,
    hospitalId,
    action: 'lab.order.cancelled',
    module: 'lab',
    entityId: orderId,
    newValues: { reason },
  });

  return updated;
}
