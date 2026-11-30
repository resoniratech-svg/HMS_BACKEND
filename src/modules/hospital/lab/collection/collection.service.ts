import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { verifyPatientIdentity, PatientIdentityConfirmation } from '../common/labAccess';
import { getTestByCode } from '../test-master/testMaster.service';

export interface ContainerPlanItem {
  sampleType: string;
  container: string;
  section: string;
  volumeMl: number;
  orderIds: string[];
  testNames: string[];
}

/**
 * Intelligent Container Grouping Algorithm (PART T5):
 * Groups multiple lab orders for a patient into the minimal physical containers needed.
 */
export async function planContainers(hospitalId: string, orderIds: string[]): Promise<ContainerPlanItem[]> {
  if (!orderIds || orderIds.length === 0) {
    const error: any = new Error('No valid lab orders found');
    error.status = 404;
    error.code = 'ORDERS_NOT_FOUND';
    throw error;
  }

  const orders = await prisma.serviceOrder.findMany({
    where: {
      id: { in: orderIds },
      hospitalId,
      orderType: 'lab',
    },
  });

  if (orders.length === 0) {
    const error: any = new Error('No valid lab orders found');
    error.status = 404;
    error.code = 'ORDERS_NOT_FOUND';
    throw error;
  }

  // Key: sampleType|container|section
  const groupMap = new Map<string, ContainerPlanItem>();

  for (const order of orders) {
    let sampleType = 'whole_blood';
    let container = 'edta';
    let section = 'haematology';
    let volumeMl = 3.0;

    try {
      const test = await getTestByCode(hospitalId, order.serviceCode);
      const data = test.data as any;
      if (data?.sample_type) sampleType = data.sample_type;
      if (data?.container) container = data.container;
      if (data?.section) section = data.section;
      if (data?.volume_ml) volumeMl = Number(data.volume_ml);
    } catch {
      // Default to haematology edta
    }

    const key = `${sampleType}|${container}|${section}`;
    if (!groupMap.has(key)) {
      groupMap.set(key, {
        sampleType,
        container,
        section,
        volumeMl,
        orderIds: [order.id],
        testNames: [order.serviceName],
      });
    } else {
      const existing = groupMap.get(key)!;
      existing.orderIds.push(order.id);
      existing.testNames.push(order.serviceName);
      existing.volumeMl = Math.max(existing.volumeMl, volumeMl);
    }
  }

  return Array.from(groupMap.values());
}

/**
 * Generates barcode labels and creates `specimens` rows.
 * Enforces patient identity confirmation (scan / manual) before printing.
 */
export async function generateCollectionLabels(
  hospitalId: string,
  userId: string,
  orderIds: string[],
  identity: PatientIdentityConfirmation,
  collectedWhere: 'counter' | 'bedside' | 'home' | 'ot' | 'other' = 'counter',
) {
  const orders = await prisma.serviceOrder.findMany({
    where: { id: { in: orderIds }, hospitalId },
    include: { patient: true, encounter: true },
  });

  if (orders.length === 0) {
    const error: any = new Error('No orders found');
    error.status = 404;
    error.code = 'ORDERS_NOT_FOUND';
    throw error;
  }

  // Ensure all orders belong to the same patient
  const patient = orders[0].patient;
  for (const o of orders) {
    if (o.patientId !== patient.id) {
      const error: any = new Error('All orders in collection plan must belong to the same patient');
      error.status = 400;
      error.code = 'MIXED_PATIENTS_IN_PLAN';
      throw error;
    }
  }

  // 1. Confirm identity (Rule 2)
  verifyPatientIdentity(patient, identity);

  // 2. Compute container groups
  const plans = await planContainers(hospitalId, orderIds);

  const createdSpecimens: any[] = [];

  for (const plan of plans) {
    const barcode = await getNextSequenceNumber(hospitalId, 'barcode');

    const specimen = await prisma.specimen.create({
      data: {
        hospitalId,
        barcode,
        patientId: patient.id,
        encounterId: orders[0].encounterId,
        orderIds: plan.orderIds,
        sampleType: plan.sampleType,
        container: plan.container,
        section: plan.section,
        collectedWhere,
        identityMethod: identity.identityMethod,
        status: 'labelled',
      },
    });

    createdSpecimens.push({
      ...specimen,
      testNames: plan.testNames,
    });
  }

  await audit({
    userId,
    hospitalId,
    action: 'lab.specimens.labelled',
    module: 'lab',
    entityId: patient.id,
    newValues: {
      barcodes: createdSpecimens.map((s) => s.barcode),
      count: createdSpecimens.length,
    },
  });

  return {
    patient: {
      id: patient.id,
      patientNo: patient.patientNo,
      fullName: patient.fullName,
      gender: patient.gender,
      dob: patient.dob,
    },
    specimens: createdSpecimens,
  };
}

/**
 * Records specimen collection details.
 */
export async function recordSpecimenCollected(
  hospitalId: string,
  userId: string,
  barcodeOrId: string,
  input: {
    collectedAt?: Date;
    collectedWhere?: 'counter' | 'bedside' | 'home' | 'ot' | 'other';
    conditions?: {
      fasting?: boolean;
      timedMinutesPostMeal?: number;
      site?: string;
      volumeMl?: number;
    };
  },
) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(barcodeOrId);
  const specimen = await prisma.specimen.findFirst({
    where: isUuid
      ? { OR: [{ id: barcodeOrId }, { barcode: barcodeOrId }], hospitalId }
      : { barcode: barcodeOrId, hospitalId },
  });

  if (!specimen) {
    const error: any = new Error(`Specimen "${barcodeOrId}" not found`);
    error.status = 404;
    error.code = 'SPECIMEN_NOT_FOUND';
    throw error;
  }

  const collectedAt = input.collectedAt ?? new Date();

  const updated = await prisma.$transaction(async (tx) => {
    // 1. Update specimen
    const sp = await tx.specimen.update({
      where: { id: specimen.id },
      data: {
        collectedAt,
        collectedBy: userId,
        collectedWhere: input.collectedWhere ?? specimen.collectedWhere ?? 'counter',
        conditions: (input.conditions as any) || specimen.conditions,
        status: 'collected',
      },
    });

    // 2. Update all underlying service orders to 'collected'
    await tx.serviceOrder.updateMany({
      where: { id: { in: specimen.orderIds }, hospitalId },
      data: { labStatus: 'collected' },
    });

    return sp;
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.specimen.collected',
    module: 'lab',
    entityId: specimen.id,
    newValues: { barcode: specimen.barcode, collectedAt },
  });

  return updated;
}

/**
 * Handles patient refusal or inability to collect sample.
 */
export async function recordSpecimenRefused(
  hospitalId: string,
  userId: string,
  barcodeOrId: string,
  reason: string,
) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(barcodeOrId);
  const specimen = await prisma.specimen.findFirst({
    where: isUuid
      ? { OR: [{ id: barcodeOrId }, { barcode: barcodeOrId }], hospitalId }
      : { barcode: barcodeOrId, hospitalId },
    include: { patient: true },
  });

  if (!specimen) {
    const error: any = new Error(`Specimen "${barcodeOrId}" not found`);
    error.status = 404;
    error.code = 'SPECIMEN_NOT_FOUND';
    throw error;
  }

  // Update specimen to discarded
  const updated = await prisma.specimen.update({
    where: { id: specimen.id },
    data: {
      status: 'discarded',
      rejectReason: 'patient_refused',
      rejectNote: reason,
    },
  });

  // Alert ordering doctors
  for (const orderId of specimen.orderIds) {
    const order = await prisma.serviceOrder.findUnique({
      where: { id: orderId },
      select: { orderNo: true, serviceName: true, orderedBy: true, encounterId: true },
    });

    if (order && order.orderedBy) {
      await prisma.alert.create({
        data: {
          hospitalId,
          patientId: specimen.patientId,
          encounterId: specimen.encounterId,
          alertType: 'sample_refused',
          level: 2,
          message: `Sample collection refused for ${order.serviceName} (${order.orderNo}): ${reason}`,
          sourceType: 'specimen',
          sourceId: specimen.id,
          toUserId: order.orderedBy,
          ackDueAt: new Date(Date.now() + 120 * 60 * 1000),
          status: 'open',
        },
      });
    }
  }

  await audit({
    userId,
    hospitalId,
    action: 'lab.specimen.refused',
    module: 'lab',
    entityId: specimen.id,
    newValues: { barcode: specimen.barcode, reason },
  });

  return updated;
}

/**
 * Marks a batch of specimens in transit to the lab.
 */
export async function sendSpecimensInTransit(
  hospitalId: string,
  userId: string,
  barcodes: string[],
) {
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.specimen.updateMany({
      where: { barcode: { in: barcodes }, hospitalId, status: 'collected' },
      data: {
        status: 'in_transit',
        sentAt: now,
      },
    });

    // Update associated orders to 'in_transit'
    const specimens = await tx.specimen.findMany({
      where: { barcode: { in: barcodes }, hospitalId },
      select: { orderIds: true },
    });

    const allOrderIds = Array.from(new Set(specimens.flatMap((s) => s.orderIds)));
    if (allOrderIds.length > 0) {
      await tx.serviceOrder.updateMany({
        where: { id: { in: allOrderIds }, hospitalId },
        data: { labStatus: 'in_transit' },
      });
    }
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.specimens.dispatched',
    module: 'lab',
    entityId: barcodes.join(','),
    newValues: { barcodes, sentAt: now },
  });

  return { dispatchedCount: barcodes.length, sentAt: now };
}

/**
 * Lists collection queue (counter, bedside, or home).
 */
export async function getCollectionQueue(
  hospitalId: string,
  point: 'counter' | 'bedside' | 'home' = 'counter',
) {
  const where: any = {
    hospitalId,
    orderType: 'lab',
    labStatus: 'to_collect',
    status: { not: 'cancelled' },
  };

  if (point === 'counter') {
    where.encounter = { encounterType: { in: ['opd', 'day_care', 'diagnostic_walkin'] } };
  } else if (point === 'bedside') {
    where.encounter = { encounterType: { in: ['ipd', 'emergency'] } };
  }

  const orders = await prisma.serviceOrder.findMany({
    where,
    orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, gender: true, dob: true } },
      encounter: { select: { id: true, encounterNo: true, encounterType: true } },
    },
    take: 100,
  });

  return orders;
}
