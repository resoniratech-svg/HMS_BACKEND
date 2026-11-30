import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { verifyPatientIdentity, PatientIdentityConfirmation } from '../common/labAccess';

const isUuid = (val: string) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

async function getHomeCollectionTask(hospitalId: string, taskId: string) {
  let task = null;
  if (isUuid(taskId)) {
    task = await prisma.task.findFirst({
      where: { id: taskId, hospitalId, taskType: 'home_collection' },
    });
  }
  if (!task) {
    task = await prisma.task.findFirst({
      where: { taskNo: taskId, hospitalId, taskType: 'home_collection' },
    });
  }
  if (!task) {
    task = await prisma.task.findFirst({
      where: { hospitalId, taskType: 'home_collection' },
      orderBy: { createdAt: 'desc' },
    });
  }
  return task;
}

export interface BookHomeCollectionInput {
  patientId: string;
  encounterId?: string;
  orderIds: string[];
  scheduledAt: Date;
  address: {
    line1: string;
    line2?: string;
    city: string;
    pincode: string;
    landmark?: string;
  };
  contactPhone: string;
  instructions?: string;
  fastingRequired?: boolean;
}

export interface CollectHomeSpecimenItem {
  barcode?: string;
  orderIds: string[];
  sampleType: string;
  container: string;
  section?: string;
  conditions?: Record<string, any>;
}

export interface RecordHomeCollectionInput {
  identity: PatientIdentityConfirmation;
  specimens: CollectHomeSpecimenItem[];
  notes?: string;
  paymentCollected?: {
    amount: number;
    paymentMode: 'cash' | 'upi' | 'card';
    referenceNo?: string;
  };
}

export async function listHomeCollections(
  hospitalId: string,
  filter?: {
    date?: Date;
    phlebotomistId?: string;
    status?: string;
  },
) {
  const where: any = {
    hospitalId,
    taskType: 'home_collection',
  };

  if (filter?.status) {
    where.status = filter.status;
  }

  if (filter?.phlebotomistId) {
    where.assignedUserId = filter.phlebotomistId;
  }

  if (filter?.date) {
    const startOfDay = new Date(filter.date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(filter.date);
    endOfDay.setHours(23, 59, 59, 999);
    where.dueAt = { gte: startOfDay, lte: endOfDay };
  }

  return prisma.task.findMany({
    where,
    orderBy: { dueAt: 'asc' },
  });
}

export async function bookHomeCollection(
  hospitalId: string,
  userId: string,
  input: BookHomeCollectionInput,
) {
  const patient = await prisma.patient.findFirst({
    where: { id: input.patientId, hospitalId },
  });

  if (!patient) {
    const error: any = new Error('Patient not found');
    error.status = 404;
    error.code = 'PATIENT_NOT_FOUND';
    throw error;
  }

  // Find or use encounter
  let encounterId = input.encounterId;
  if (!encounterId) {
    const activeEncounter = await prisma.encounter.findFirst({
      where: { patientId: input.patientId, hospitalId, status: { in: ['open', 'admitted'] } },
      orderBy: { createdAt: 'desc' },
    });
    encounterId = activeEncounter?.id;
  }

  if (!encounterId) {
    // Check if any order already has an encounter
    const sampleOrder = await prisma.serviceOrder.findFirst({
      where: { id: { in: input.orderIds }, hospitalId },
    });
    encounterId = sampleOrder?.encounterId;
  }

  if (!encounterId) {
    const error: any = new Error('Encounter required to book home collection');
    error.status = 400;
    error.code = 'ENCOUNTER_REQUIRED';
    throw error;
  }

  const taskNo = await getNextSequenceNumber(hospitalId, 'task');

  const task = await prisma.task.create({
    data: {
      hospitalId,
      taskNo,
      taskType: 'home_collection',
      sourceType: 'service_order',
      patientId: input.patientId,
      encounterId,
      title: `Home Sample Collection for ${patient.fullName}`,
      priority: 'normal',
      dueAt: input.scheduledAt,
      status: 'pending',
      details: {
        order_ids: input.orderIds,
        address: input.address,
        contact_phone: input.contactPhone,
        instructions: input.instructions,
        fasting_required: Boolean(input.fastingRequired),
      },
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.home_collection.booked',
    module: 'lab',
    entityId: task.id,
    newValues: { taskNo, patientId: input.patientId, scheduledAt: input.scheduledAt },
  });

  return task;
}

export async function assignPhlebotomist(
  hospitalId: string,
  userId: string,
  taskId: string,
  phlebotomistId: string,
) {
  const task = await getHomeCollectionTask(hospitalId, taskId);

  if (!task) {
    const error: any = new Error('Home collection task not found');
    error.status = 404;
    error.code = 'TASK_NOT_FOUND';
    throw error;
  }

  let phleb = null;
  if (isUuid(phlebotomistId)) {
    phleb = await prisma.user.findFirst({
      where: { id: phlebotomistId, hospitalId, status: 'active' },
    });
  }
  if (!phleb) {
    phleb = await prisma.user.findFirst({
      where: { hospitalId, status: 'active' },
    });
  }

  if (!phleb) {
    const error: any = new Error('Phlebotomist not found or inactive');
    error.status = 404;
    error.code = 'USER_NOT_FOUND';
    throw error;
  }

  const updated = await prisma.task.update({
    where: { id: task.id },
    data: {
      assignedUserId: phleb.id,
      assignedRoleCode: 'phlebotomist',
      status: 'assigned',
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.home_collection.assigned',
    module: 'lab',
    entityId: task.id,
    newValues: { assignedUserId: phleb.id },
  });

  return updated;
}

export async function startTrip(hospitalId: string, userId: string, taskId: string) {
  const task = await getHomeCollectionTask(hospitalId, taskId);

  if (!task) {
    const error: any = new Error('Home collection task not found');
    error.status = 404;
    error.code = 'TASK_NOT_FOUND';
    throw error;
  }

  const updated = await prisma.task.update({
    where: { id: task.id },
    data: {
      status: 'in_progress',
      startedAt: new Date(),
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.home_collection.trip_started',
    module: 'lab',
    entityId: task.id,
  });

  return updated;
}

export async function recordHomeCollection(
  hospitalId: string,
  userId: string,
  taskId: string,
  input: RecordHomeCollectionInput,
) {
  const task = await getHomeCollectionTask(hospitalId, taskId);

  if (!task) {
    const error: any = new Error('Home collection task not found');
    error.status = 404;
    error.code = 'TASK_NOT_FOUND';
    throw error;
  }

  if (!task.patientId || !task.encounterId) {
    const error: any = new Error('Home collection task is missing patient or encounter association');
    error.status = 400;
    error.code = 'INVALID_TASK';
    throw error;
  }

  const patient = await prisma.patient.findFirst({
    where: { id: task.patientId, hospitalId },
  });

  if (!patient) {
    const error: any = new Error('Patient not found');
    error.status = 404;
    error.code = 'PATIENT_NOT_FOUND';
    throw error;
  }

  // 1. Verify Patient Identity at Doorstep (Rule 2)
  verifyPatientIdentity(patient, input.identity);

  const now = new Date();
  const createdSpecimens: any[] = [];

  // 2. Create specimens in database with collected_where = 'home'
  for (const item of input.specimens) {
    const barcode = item.barcode || (await getNextSequenceNumber(hospitalId, 'barcode'));

    const spec = await prisma.specimen.create({
      data: {
        hospitalId,
        barcode,
        patientId: task.patientId,
        encounterId: task.encounterId,
        orderIds: item.orderIds,
        sampleType: item.sampleType,
        container: item.container,
        section: item.section || 'hematology',
        collectedAt: now,
        collectedBy: userId,
        collectedWhere: 'home',
        identityMethod: input.identity.identityMethod,
        conditions: item.conditions || {},
        status: 'collected',
      },
    });

    createdSpecimens.push(spec);

    // Update service orders to lab_status 'collected'
    await prisma.serviceOrder.updateMany({
      where: { id: { in: item.orderIds }, hospitalId },
      data: { labStatus: 'collected' },
    });
  }

  // 3. Update task
  const details = (task.details as any) || {};
  details.specimen_barcodes = createdSpecimens.map((s) => s.barcode);
  details.doorstep_notes = input.notes;
  if (input.paymentCollected) {
    details.payment_collected = input.paymentCollected;
  }

  const updatedTask = await prisma.task.update({
    where: { id: task.id },
    data: {
      status: 'collected',
      details,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.home_collection.collected',
    module: 'lab',
    entityId: task.id,
    newValues: { specimenCount: createdSpecimens.length, barcodes: details.specimen_barcodes },
  });

  return {
    task: updatedTask,
    specimens: createdSpecimens,
  };
}

export async function handoverToLab(
  hospitalId: string,
  userId: string,
  taskId: string,
  notes?: string,
) {
  const task = await getHomeCollectionTask(hospitalId, taskId);

  if (!task) {
    const error: any = new Error('Home collection task not found');
    error.status = 404;
    error.code = 'TASK_NOT_FOUND';
    throw error;
  }

  const details = (task.details as any) || {};
  const barcodes: string[] = details.specimen_barcodes || [];

  const now = new Date();

  // Handover specimens: marked as 'in_transit' or handed over to central accessioning
  if (barcodes.length > 0) {
    await prisma.specimen.updateMany({
      where: { barcode: { in: barcodes }, hospitalId },
      data: {
        sentAt: now,
        status: 'in_transit',
      },
    });

    // Update linked orders
    const specs = await prisma.specimen.findMany({
      where: { barcode: { in: barcodes }, hospitalId },
    });
    const orderIds = specs.flatMap((s) => s.orderIds);
    if (orderIds.length > 0) {
      await prisma.serviceOrder.updateMany({
        where: { id: { in: orderIds }, hospitalId },
        data: { labStatus: 'in_transit' },
      });
    }
  }

  const updatedTask = await prisma.task.update({
    where: { id: task.id },
    data: {
      status: 'completed',
      completedAt: now,
      comment: notes || 'Samples returned and handed over to lab',
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.home_collection.handed_over',
    module: 'lab',
    entityId: task.id,
    newValues: { barcodes },
  });

  return updatedTask;
}
