import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';

export interface StorageLocationInput {
  rack?: string;
  position?: string;
  discardAfterDays?: number;
}

/**
 * Scans barcode and returns full accession details.
 */
export async function scanBarcodeDetails(hospitalId: string, barcodeOrId: string) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(barcodeOrId);
  const specimen = await prisma.specimen.findFirst({
    where: isUuid
      ? { OR: [{ id: barcodeOrId }, { barcode: barcodeOrId }], hospitalId }
      : { barcode: barcodeOrId, hospitalId },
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

  if (!specimen) {
    const error: any = new Error(`Specimen "${barcodeOrId}" not found`);
    error.status = 404;
    error.code = 'SPECIMEN_NOT_FOUND';
    throw error;
  }

  const orders = await prisma.serviceOrder.findMany({
    where: {
      id: { in: specimen.orderIds },
      hospitalId,
    },
    select: {
      id: true,
      orderNo: true,
      serviceCode: true,
      serviceName: true,
      priority: true,
      labStatus: true,
      clinicalQuestion: true,
    },
  });

  return {
    specimen,
    orders,
  };
}

/**
 * Accepts a specimen into the lab bench.
 * Transitions specimen to 'received' and orders to 'received'.
 */
export async function acceptSpecimen(
  hospitalId: string,
  userId: string,
  barcodeOrId: string,
  input?: { section?: string; storage?: StorageLocationInput },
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

  const now = new Date();
  const discardAfterDays = input?.storage?.discardAfterDays ?? 7; // default 7 days retention
  const discardAfter = new Date(now.getTime() + discardAfterDays * 24 * 60 * 60 * 1000);

  const storageData = input?.storage
    ? {
        rack: input.storage.rack ?? 'RACK-01',
        position: input.storage.position ?? 'A1',
        discardAfter: discardAfter.toISOString(),
      }
    : specimen.storage;

  const updated = await prisma.$transaction(async (tx) => {
    const sp = await tx.specimen.update({
      where: { id: specimen.id },
      data: {
        status: 'received',
        receivedAt: now,
        receivedBy: userId,
        section: input?.section ?? specimen.section,
        storage: storageData as any,
      },
    });

    await tx.serviceOrder.updateMany({
      where: { id: { in: specimen.orderIds }, hospitalId },
      data: { labStatus: 'received' },
    });

    return sp;
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.specimen.accepted',
    module: 'lab',
    entityId: specimen.id,
    newValues: { barcode: specimen.barcode, section: updated.section },
  });

  return updated;
}

/**
 * Rejects a specimen (haemolysed, clotted, insufficient volume, etc.).
 * Creates an urgent 'recollection' task, alerts ordering clinician, and keeps order open.
 */
export async function rejectSpecimen(
  hospitalId: string,
  userId: string,
  barcodeOrId: string,
  input: { reason: string; note?: string },
) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(barcodeOrId);
  const specimen = await prisma.specimen.findFirst({
    where: isUuid
      ? { OR: [{ id: barcodeOrId }, { barcode: barcodeOrId }], hospitalId }
      : { barcode: barcodeOrId, hospitalId },
    include: { patient: true, encounter: true },
  });

  if (!specimen) {
    const error: any = new Error(`Specimen "${barcodeOrId}" not found`);
    error.status = 404;
    error.code = 'SPECIMEN_NOT_FOUND';
    throw error;
  }

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    // 1. Mark specimen rejected
    const sp = await tx.specimen.update({
      where: { id: specimen.id },
      data: {
        status: 'rejected',
        rejectReason: input.reason,
        rejectNote: input.note ?? null,
      },
    });

    // 2. Mark orders as 'rejected' (order stays open for recollection)
    await tx.serviceOrder.updateMany({
      where: { id: { in: specimen.orderIds }, hospitalId },
      data: { labStatus: 'rejected' },
    });

    // 3. Create high-priority recollection task (Rule 4)
    const isBedside = specimen.encounter.encounterType === 'ipd' || specimen.encounter.encounterType === 'emergency';
    const assignedRole = isBedside ? 'nurse' : 'phlebotomist';
    const taskNo = await getNextSequenceNumber(hospitalId, 'task');

    const recollectionTask = await tx.task.create({
      data: {
        hospitalId,
        taskNo,
        taskType: 'recollection',
        sourceType: 'specimen',
        sourceId: specimen.id,
        patientId: specimen.patientId,
        encounterId: specimen.encounterId,
        title: `RE-COLLECTION REQUIRED: Sample ${specimen.barcode} rejected (${input.reason})`,
        priority: 'urgent',
        assignedRoleCode: assignedRole,
        dueAt: new Date(now.getTime() + 60 * 60 * 1000), // Due within 1 hour
        details: {
          originalBarcode: specimen.barcode,
          rejectReason: input.reason,
          rejectNote: input.note,
          orderIds: specimen.orderIds,
          sampleType: specimen.sampleType,
          container: specimen.container,
        },
        status: 'pending',
        createdBy: userId,
      },
    });

    // 4. Alert ordering doctors
    const orders = await tx.serviceOrder.findMany({
      where: { id: { in: specimen.orderIds }, hospitalId },
      select: { id: true, orderNo: true, serviceName: true, orderedBy: true },
    });

    for (const order of orders) {
      if (order.orderedBy) {
        await tx.alert.create({
          data: {
            hospitalId,
            patientId: specimen.patientId,
            encounterId: specimen.encounterId,
            alertType: 'sample_rejected',
            level: 2,
            message: `SAMPLE REJECTED: ${order.serviceName} (${order.orderNo}) for ${specimen.patient.fullName}. Reason: ${input.reason}. Recollection requested.`,
            sourceType: 'service_order',
            sourceId: order.id,
            toUserId: order.orderedBy,
            ackDueAt: new Date(now.getTime() + 60 * 60 * 1000),
            status: 'open',
          },
        });
      }
    }

    await audit({
      userId,
      hospitalId,
      action: 'lab.specimen.rejected',
      module: 'lab',
      entityId: specimen.id,
      newValues: { barcode: specimen.barcode, reason: input.reason, recollectionTaskId: recollectionTask.id },
    });

    return {
      specimen: sp,
      recollectionTask,
    };
  });
}

/**
 * Batch acceptance of multiple barcodes.
 */
export async function batchAcceptSpecimens(
  hospitalId: string,
  userId: string,
  barcodes: string[],
) {
  const results: any[] = [];

  for (const barcode of barcodes) {
    try {
      const sp = await acceptSpecimen(hospitalId, userId, barcode);
      results.push({ barcode, success: true, status: sp.status });
    } catch (err: any) {
      results.push({ barcode, success: false, error: err.message });
    }
  }

  return results;
}

/**
 * Updates physical storage location of an accessioned specimen.
 */
export async function updateSpecimenStorage(
  hospitalId: string,
  userId: string,
  barcodeOrId: string,
  storage: StorageLocationInput,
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

  const updated = await prisma.specimen.update({
    where: { id: specimen.id },
    data: {
      storage: storage as any,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.specimen.storage_updated',
    module: 'lab',
    entityId: specimen.id,
    newValues: { barcode: specimen.barcode, storage },
  });

  return updated;
}
