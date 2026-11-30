import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { sanitizePatientForRadiology } from '../common/radiologyAccess';

export interface WorklistFilter {
  modality?: string;
  status?: string;
  priority?: string;
  ward?: string;
  from?: string;
  to?: string;
  doctor?: string;
  search?: string;
}

/**
 * Lists released radiology orders and studies matching filter criteria.
 */
export async function getRadiologyWorklist(hospitalId: string, filter: WorklistFilter) {
  const where: any = {
    hospitalId,
    orderType: 'radiology',
    status: { not: 'cancelled' },
  };

  if (filter.status) {
    where.radStatus = filter.status;
  }
  if (filter.priority) {
    where.priority = filter.priority;
  }
  if (filter.doctor) {
    where.orderedBy = filter.doctor;
  }
  if (filter.from || filter.to) {
    where.createdAt = {};
    if (filter.from) where.createdAt.gte = new Date(filter.from);
    if (filter.to) where.createdAt.lte = new Date(filter.to);
  }

  const orders = await prisma.serviceOrder.findMany({
    where,
    orderBy: [
      { priority: 'desc' },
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
          currentBedId: true,
        },
      },
      doctor: {
        select: {
          id: true,
          name: true,
          employeeCode: true,
        },
      },
    },
    take: 100,
  });

  // Fetch linked imaging studies for these orders
  const orderIds = orders.map((o) => o.id);
  const studies = await prisma.imagingStudy.findMany({
    where: {
      hospitalId,
      orderIds: { hasSome: orderIds },
    },
    include: {
      room: { select: { id: true, name: true, code: true } },
    },
  });

  const studyByOrderId = new Map<string, any>();
  for (const s of studies) {
    for (const oid of s.orderIds) {
      studyByOrderId.set(oid, s);
    }
  }

  const now = Date.now();
  const results = [];

  for (const order of orders) {
    const study = studyByOrderId.get(order.id);

    // Apply modality filter if specified
    if (filter.modality && study && study.modality.toLowerCase() !== filter.modality.toLowerCase()) {
      continue;
    }

    // Apply ward filter if specified
    if (filter.ward && order.encounter?.currentBedId !== filter.ward) {
      continue;
    }

    // Apply search filter (patient name, patientNo, accessionNo, orderNo)
    if (filter.search) {
      const q = filter.search.toLowerCase();
      const matchOrder = order.orderNo.toLowerCase().includes(q);
      const matchPatient = order.patient?.fullName.toLowerCase().includes(q) || order.patient?.patientNo.toLowerCase().includes(q);
      const matchAccession = study?.accessionNo.toLowerCase().includes(q);
      if (!matchOrder && !matchPatient && !matchAccession) {
        continue;
      }
    }

    let tatRemainingMinutes: number | null = null;
    let tatBreached = false;
    if (order.tatDueAt) {
      tatRemainingMinutes = Math.round((order.tatDueAt.getTime() - now) / 60000);
      tatBreached = tatRemainingMinutes < 0;
    }

    results.push({
      orderId: order.id,
      orderNo: order.orderNo,
      serviceCode: order.serviceCode,
      serviceName: order.serviceName,
      priority: order.priority,
      paymentStatus: order.paymentStatus,
      radStatus: order.radStatus || 'to_schedule',
      clinicalQuestion: order.clinicalQuestion,
      tatDueAt: order.tatDueAt,
      tatRemainingMinutes,
      tatBreached,
      orderedAt: order.createdAt,
      orderedBy: order.doctor ? { id: order.doctor.id, name: order.doctor.name } : null,
      patient: sanitizePatientForRadiology(order.patient, order.encounter, study),
      study: study
        ? {
            id: study.id,
            accessionNo: study.accessionNo,
            modality: study.modality,
            bodyPart: study.bodyPart,
            side: study.side,
            status: study.status,
            roomId: study.roomId,
            roomName: study.room?.name ?? null,
            machineCode: study.machineCode,
            scheduledStart: study.scheduledStart,
            scheduledEnd: study.scheduledEnd,
            walkIn: study.walkIn,
          }
        : null,
    });
  }

  return results;
}

/**
 * Returns STAT orders board prioritizing emergency imaging.
 */
export async function getStatBoard(hospitalId: string) {
  const orders = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      orderType: 'radiology',
      priority: 'stat',
      radStatus: { notIn: ['signed', 'released', 'cancelled'] },
    },
    orderBy: [{ createdAt: 'asc' }],
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, gender: true, dob: true } },
      encounter: { select: { id: true, encounterNo: true, encounterType: true, currentBedId: true } },
      doctor: { select: { id: true, name: true } },
    },
  });

  const orderIds = orders.map((o) => o.id);
  const studies = await prisma.imagingStudy.findMany({
    where: { hospitalId, orderIds: { hasSome: orderIds } },
  });

  const studyMap = new Map<string, any>();
  for (const s of studies) {
    for (const oid of s.orderIds) {
      studyMap.set(oid, s);
    }
  }

  const now = Date.now();
  return orders.map((o) => {
    const study = studyMap.get(o.id);
    const elapsedMinutes = Math.round((now - o.createdAt.getTime()) / 60000);
    const tatRemaining = o.tatDueAt ? Math.round((o.tatDueAt.getTime() - now) / 60000) : null;

    return {
      orderId: o.id,
      orderNo: o.orderNo,
      serviceName: o.serviceName,
      radStatus: o.radStatus,
      tatDueAt: o.tatDueAt,
      elapsedMinutes,
      tatRemainingMinutes: tatRemaining,
      isBreached: tatRemaining !== null && tatRemaining < 0,
      orderedAt: o.createdAt,
      orderedBy: o.doctor?.name ?? null,
      patient: sanitizePatientForRadiology(o.patient, o.encounter, study),
      study: study
        ? {
            id: study.id,
            accessionNo: study.accessionNo,
            modality: study.modality,
            status: study.status,
            room_id: study.roomId,
            machine_code: study.machineCode,
            started_at: study.startedAt,
          }
        : null,
    };
  });
}

/**
 * Returns the reporting queue for radiologists.
 * Scanned studies or preliminary reports awaiting final radiologist review and sign.
 */
export async function getReportingQueue(
  hospitalId: string,
  filter?: { modality?: string; radiologistId?: string },
) {
  const where: any = {
    hospitalId,
    status: { in: ['scanned', 'images_received'] },
  };

  if (filter?.modality) {
    where.modality = filter.modality.toLowerCase();
  }

  const studies = await prisma.imagingStudy.findMany({
    where,
    orderBy: [{ endedAt: 'asc' }],
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, gender: true, dob: true } },
      encounter: { select: { id: true, encounterNo: true, encounterType: true } },
      reports: {
        orderBy: [{ version: 'desc' }],
        take: 1,
      },
    },
  });

  const now = Date.now();
  return studies.map((s) => {
    const latestReport = s.reports[0] || null;
    const waitingMinutes = Math.round((now - (s.endedAt ? s.endedAt.getTime() : s.createdAt.getTime())) / 60000);

    return {
      studyId: s.id,
      accessionNo: s.accessionNo,
      procedureCode: s.procedureCode,
      procedureName: s.procedureName,
      modality: s.modality,
      bodyPart: s.bodyPart,
      side: s.side,
      status: s.status,
      scannedAt: s.endedAt,
      waitingMinutes,
      hasPreliminary: latestReport?.status === 'preliminary',
      latestReportId: latestReport?.id ?? null,
      patient: sanitizePatientForRadiology(s.patient, s.encounter, s),
    };
  });
}

/**
 * Retrieves the complete radiology view of a service order.
 */
export async function getOrderRadiologyView(hospitalId: string, orderId: string) {
  const order = await prisma.serviceOrder.findFirst({
    where: { id: orderId, hospitalId, orderType: 'radiology' },
    include: {
      patient: true,
      encounter: true,
      doctor: { select: { id: true, name: true, employeeCode: true } },
    },
  });

  if (!order) {
    const error: any = new Error('Radiology order not found');
    error.status = 404;
    error.code = 'ORDER_NOT_FOUND';
    throw error;
  }

  // Find linked study
  const study = await prisma.imagingStudy.findFirst({
    where: { hospitalId, orderIds: { has: order.id } },
    include: {
      room: { select: { id: true, name: true, code: true } },
      reports: { orderBy: [{ version: 'desc' }] },
    },
  });

  // Fetch patient allergies
  const allergies = await prisma.allergy.findMany({
    where: { patientId: order.patientId, status: 'active' },
    select: { substance: true, reaction: true, severity: true },
  });

  // Fetch latest serum creatinine / eGFR for kidney safety check
  const latestKidney = await prisma.labResult.findFirst({
    where: {
      patientId: order.patientId,
      parameterCode: { in: ['CREAT', 'EGFR', 'CREATININE', 'SERUM_CREATININE'] },
      status: 'approved',
    },
    orderBy: [{ enteredAt: 'desc' }],
    select: { parameterCode: true, parameterName: true, valueNum: true, unit: true, enteredAt: true },
  });

  return {
    order: {
      id: order.id,
      orderNo: order.orderNo,
      serviceCode: order.serviceCode,
      serviceName: order.serviceName,
      priority: order.priority,
      paymentStatus: order.paymentStatus,
      radStatus: order.radStatus,
      tatDueAt: order.tatDueAt,
      clinicalQuestion: order.clinicalQuestion,
      clinical: order.clinical,
      details: order.details,
      createdAt: order.createdAt,
      orderedBy: order.doctor,
    },
    patient: sanitizePatientForRadiology(
      order.patient,
      order.encounter,
      study,
      {
        allergies: allergies.map((a) => `${a.substance} (${a.reaction || 'allergic'})`),
        latestKidneyResult: latestKidney,
      },
    ),
    study: study || null,
  };
}

/**
 * Cancels a radiology order and any associated imaging study.
 */
export async function cancelRadiologyOrder(
  hospitalId: string,
  userId: string,
  orderId: string,
  reason: string,
) {
  const order = await prisma.serviceOrder.findFirst({
    where: { id: orderId, hospitalId, orderType: 'radiology' },
  });

  if (!order) {
    const error: any = new Error('Radiology order not found');
    error.status = 404;
    error.code = 'ORDER_NOT_FOUND';
    throw error;
  }

  if (['scanned', 'images_received', 'signed', 'released'].includes(order.radStatus || '')) {
    const error: any = new Error(`Cannot cancel order in status "${order.radStatus}"`);
    error.status = 409;
    error.code = 'ORDER_ALREADY_PROCESSED';
    throw error;
  }

  await prisma.$transaction(async (tx) => {
    await tx.serviceOrder.update({
      where: { id: order.id },
      data: {
        status: 'cancelled',
        radStatus: 'cancelled',
      },
    });

    // Cancel linked study if still in to_schedule/scheduled/checked_in/on_hold
    const study = await tx.imagingStudy.findFirst({
      where: { hospitalId, orderIds: { has: order.id } },
    });

    if (study && ['to_schedule', 'scheduled', 'checked_in', 'on_hold'].includes(study.status)) {
      await tx.imagingStudy.update({
        where: { id: study.id },
        data: {
          status: 'cancelled',
          cancelReason: reason,
        },
      });
    }
  });

  await audit({
    userId,
    hospitalId,
    action: 'radiology.order.cancelled',
    module: 'radiology',
    entityId: order.id,
    newValues: { orderNo: order.orderNo, reason },
  });

  return { success: true, message: `Order ${order.orderNo} cancelled` };
}
