import { Prisma } from '@prisma/client';
import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { InitiateRecallInput, CloseRecallInput } from './recalls.schemas';

/**
 * Finds or auto-creates a designated quarantine store.
 */
async function getOrCreateQuarantineStore(hospitalId: string) {
  let qStore = await prisma.location.findFirst({
    where: {
      hospitalId,
      locationType: 'store',
      status: 'active',
      attributes: { path: ['store_type'], equals: 'quarantine' },
    },
  });

  if (!qStore) {
    qStore = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'store',
        code: `STR-QUAR-${Date.now().toString().slice(-4)}`,
        name: 'Pharmacy Quarantine Store',
        attributes: { store_type: 'quarantine', sellable: false },
        status: 'active',
      },
    });
  }

  return qStore;
}

/**
 * Initiates a statutory drug recall, locks batch inventory into quarantine,
 * traces affected patients, and raises high-priority clinical alerts to doctors (PART T4 Module 10).
 */
export async function initiateDrugRecall(
  hospitalId: string,
  input: InitiateRecallInput,
  actor: { sub: string; role: string; name?: string }
) {
  const item = await prisma.item.findFirstOrThrow({
    where: { id: input.itemId, hospitalId },
  });

  const recallNo = await getNextSequenceNumber(hospitalId, 'recall');
  const quarantineStore = await getOrCreateQuarantineStore(hospitalId);

  return prisma.$transaction(async (tx) => {
    // 1. Move remaining stock across all active stores into quarantine
    let totalQuantityBlocked = 0;

    for (const batchNo of input.batchNos) {
      // Find all movements in non-quarantine locations
      const balances = await tx.stockMovement.groupBy({
        by: ['locationId'],
        where: {
          hospitalId,
          itemId: input.itemId,
          batchNo,
          locationId: { not: quarantineStore.id },
        },
        _sum: { qty: true },
      });

      for (const b of balances) {
        const availableInStore = Number(b._sum.qty ?? 0);
        if (availableInStore > 0) {
          totalQuantityBlocked += availableInStore;

          // Issue out of active store
          await tx.stockMovement.create({
            data: {
              hospitalId,
              itemId: input.itemId,
              locationId: b.locationId,
              batchNo,
              qty: new Prisma.Decimal(-availableInStore),
              movementType: 'quarantine_out',
              referenceType: 'drug_recall',
              reason: `Batch recall ${recallNo}: moved to quarantine`.slice(0, 60),
              createdBy: actor.sub,
            },
          });

          // Move into quarantine store
          await tx.stockMovement.create({
            data: {
              hospitalId,
              itemId: input.itemId,
              locationId: quarantineStore.id,
              batchNo,
              qty: new Prisma.Decimal(availableInStore),
              movementType: 'quarantine_in',
              referenceType: 'drug_recall',
              reason: `Batch recall ${recallNo}: quarantined`.slice(0, 60),
              createdBy: actor.sub,
            },
          });
        }
      }
    }

    // 2. Trace affected patients & prescribers from dispensations
    const dispensations = await tx.dispensation.findMany({
      where: {
        hospitalId,
        status: 'completed',
      },
      include: {
        patient: true,
        encounter: {
          include: {
            doctorUser: true,
          },
        },
      },
    });

    const affectedPatients: any[] = [];
    const doctorsToAlert = new Set<string>();

    for (const disp of dispensations) {
      const lines = (disp.lines as any[]) || [];
      for (const line of lines) {
        if (line.itemId === input.itemId && input.batchNos.includes(line.batchNo)) {
          const patientName =
            disp.patient?.fullName ?? (disp.customer as any)?.name ?? 'Walk-in Customer';
          const doctorId = disp.encounter?.doctorUserId;
          const doctorName =
            disp.encounter?.doctorUser?.name ?? (disp as any).outsidePrescriber?.name ?? 'Doctor';

          if (doctorId) {
            doctorsToAlert.add(doctorId);
          }

          affectedPatients.push({
            dispensationId: disp.id,
            dispenseNo: disp.dispenseNo,
            patientId: disp.patientId,
            patientName,
            mobile: disp.patient?.mobile ?? (disp.customer as any)?.mobile,
            batchNo: line.batchNo,
            quantity: line.qty,
            dispensedAt: disp.createdAt.toISOString(),
            encounterId: disp.encounterId,
            doctorId,
            doctorName,
          });
        }
      }
    }

    // 3. Dispatch high-priority clinical alerts to prescribers
    for (const docId of doctorsToAlert) {
      await tx.alert.create({
        data: {
          hospitalId,
          toUserId: docId,
          alertType: 'drug_recall',
          level: 3, // High urgency
          message: `URGENT RECALL: ${item.name} (Batch: ${input.batchNos.join(
            ', '
          )}) has been recalled by ${input.source}. Some of your patients were dispensed this batch. Check recall dossier ${recallNo}.`,
          status: 'open',
        },
      });
    }

    // 4. Create DrugRecall record
    const drugRecall = await tx.drugRecall.create({
      data: {
        hospitalId,
        recallNo,
        itemId: input.itemId,
        batchNos: input.batchNos,
        source: input.source ?? 'manufacturer',
        noticeFile: (input.noticeFile ?? {}) as Prisma.InputJsonValue,
        reason: input.reason,
        recalledAt: new Date(),
        blockedBy: actor.sub,
        quantityBlocked: new Prisma.Decimal(totalQuantityBlocked),
        affected: affectedPatients as Prisma.InputJsonValue,
        doctorsInformedAt: doctorsToAlert.size > 0 ? new Date() : null,
        status: 'open',
      },
    });

    await audit({
      hospitalId,
      userId: actor.sub,
      module: 'pharmacy',
      entityId: drugRecall.id,
      action: 'INITIATE_DRUG_RECALL',
      newValues: {
        recallNo,
        totalQuantityBlocked,
        affectedPatientsCount: affectedPatients.length,
        informedDoctorsCount: doctorsToAlert.size,
      },
    });

    return {
      recall: drugRecall,
      quantityBlocked: totalQuantityBlocked,
      affectedPatientsCount: affectedPatients.length,
      affectedPatients,
      informedDoctorsCount: doctorsToAlert.size,
    };
  });
}

/**
 * Lists all drug recalls for the hospital.
 */
export async function listDrugRecalls(hospitalId: string, status?: string) {
  return prisma.drugRecall.findMany({
    where: {
      hospitalId,
      ...(status ? { status } : {}),
    },
    include: {
      item: true,
      blockedUser: {
        select: { id: true, name: true, role: true },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
}

/**
 * Retrieves full details of a specific drug recall including quarantine movements.
 */
export async function getDrugRecallDetails(hospitalId: string, recallId: string) {
  const recall = await prisma.drugRecall.findFirst({
    where: {
      hospitalId,
      OR: [{ id: recallId }, { recallNo: recallId }],
    },
    include: {
      item: true,
      blockedUser: {
        select: { id: true, name: true, role: true },
      },
    },
  });

  if (!recall) {
    throw Object.assign(new Error(`Recall not found with identifier "${recallId}".`), {
      status: 404,
      code: 'RECALL_NOT_FOUND',
    });
  }

  const movements = await prisma.stockMovement.findMany({
    where: {
      hospitalId,
      referenceType: 'drug_recall',
      itemId: recall.itemId,
      batchNo: { in: recall.batchNos },
    },
    include: {
      location: { select: { id: true, name: true, code: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return {
    ...recall,
    movements,
  };
}

/**
 * Closes or resolves a drug recall after supplier return or destruction.
 */
export async function closeDrugRecall(
  hospitalId: string,
  recallId: string,
  input: CloseRecallInput,
  actor: { sub: string; role: string }
) {
  const recall = await prisma.drugRecall.findFirstOrThrow({
    where: { id: recallId, hospitalId },
  });

  const updated = await prisma.drugRecall.update({
    where: { id: recall.id },
    data: {
      status: 'closed',
    },
  });

  await audit({
    hospitalId,
    userId: actor.sub,
    module: 'pharmacy',
    entityId: recall.id,
    action: 'CLOSE_DRUG_RECALL',
    newValues: { actionTaken: input.actionTaken, notes: input.notes },
  });

  return updated;
}

/**
 * Generates statutory Drug Recall Dossier PDF with patient list & quarantine movements.
 */
export async function generateRecallDossierPdf(
  hospitalId: string,
  recallId: string
): Promise<Buffer> {
  const hospital = await prisma.hospital.findUniqueOrThrow({ where: { id: hospitalId } });
  const recall = await prisma.drugRecall.findFirstOrThrow({
    where: { id: recallId, hospitalId },
    include: { item: true, blockedUser: true },
  });

  const affectedPatients = (recall.affected as any[]) || [];

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 35, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc.fontSize(16).text(hospital.name, { align: 'center' });
    doc.fontSize(12).text('STATUTORY DRUG RECALL & TRACING DOSSIER', { align: 'center' });
    doc.fontSize(9).text(`Recall Reference: ${recall.recallNo} | Status: ${recall.status.toUpperCase()}`, {
      align: 'center',
    });
    doc.moveDown(0.5);
    doc.strokeColor('#cccccc').moveTo(35, doc.y).lineTo(560, doc.y).stroke();
    doc.moveDown(0.5);

    // Recall Meta
    doc.fontSize(10);
    doc.text(`Drug Recalled: ${recall.item.name} (${recall.item.code})`);
    doc.text(`Batch Numbers: ${recall.batchNos.join(', ')}`);
    doc.text(`Source: ${recall.source.toUpperCase()}`);
    doc.text(`Date of Recall: ${recall.recalledAt.toISOString().slice(0, 10)}`);
    doc.text(`Initiated By: ${recall.blockedUser.name}`);
    doc.text(`Quantity Quarantined: ${recall.quantityBlocked}`);
    doc.text(`Reason: ${recall.reason}`);
    doc.moveDown();

    // Section 2: Affected Patients
    doc.fontSize(12).text(`Affected Patients Tracing Report (${affectedPatients.length} identified)`);
    doc.moveDown(0.5);

    const yTop = doc.y;
    doc.fontSize(8);
    doc.text('Date', 35, yTop);
    doc.text('Patient Name', 105, yTop);
    doc.text('Mobile', 240, yTop);
    doc.text('Batch', 330, yTop);
    doc.text('Qty', 390, yTop);
    doc.text('Prescriber', 430, yTop);
    doc.moveDown(0.5);
    doc.strokeColor('#e0e0e0').moveTo(35, doc.y).lineTo(560, doc.y).stroke();
    doc.moveDown(0.3);

    for (const pat of affectedPatients) {
      const lineY = doc.y;
      doc.text(pat.dispensedAt.slice(0, 10), 35, lineY);
      doc.text(pat.patientName, 105, lineY, { width: 130 });
      doc.text(pat.mobile ?? 'N/A', 240, lineY);
      doc.text(pat.batchNo, 330, lineY);
      doc.text(String(pat.quantity), 390, lineY);
      doc.text(pat.doctorName, 430, lineY, { width: 130 });
      doc.moveDown();
    }

    doc.end();
  });
}
