import { Prisma } from '@prisma/client';
import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { verifyWitnessToken } from '../common/pharmacyAccess';
import {
  RecordControlledTransactionInput,
  ReconcileDiscrepancyInput,
  GetControlledRegisterQueryInput,
} from './controlled.schemas';

/**
 * Records a transaction in the pharmacy store's Controlled Drug Register (PART T4 Module 8).
 * Mandates second-person witness verification for 'issue' and 'waste'.
 */
export async function recordControlledTransaction(
  hospitalId: string,
  input: RecordControlledTransactionInput,
  actor: { sub: string; role: string }
) {
  // 1. Verify item is a controlled drug
  const item = await prisma.item.findFirstOrThrow({
    where: { id: input.itemId, hospitalId },
  });
  const attrs = (item.attributes as Record<string, any>) || {};
  const isControlled = Boolean(attrs.controlled || attrs.schedule === 'X');

  if (!isControlled) {
    throw Object.assign(
      new Error(`Item "${item.name}" is not classified as a controlled drug or Schedule X.`),
      { status: 400, code: 'NOT_CONTROLLED_DRUG' }
    );
  }

  // 2. Witness check: issues and wastage require a second user confirmation token
  let witnessUserId: string | null = null;
  let witnessRole: string | null = null;

  if (input.transactionType === 'issue' || input.transactionType === 'waste') {
    const witnessRes = verifyWitnessToken(input.witnessToken, hospitalId, actor.sub);
    witnessUserId = witnessRes.witnessUserId;
    witnessRole = witnessRes.witnessRole;
  }

  // 3. Find or create daily shift row in controlled_drug_register for this store & item
  const today = new Date().toISOString().slice(0, 10);
  const shiftDate = new Date(today);
  const shiftName = 'General Shift';

  return prisma.$transaction(async (tx) => {
    let regRow = await tx.controlledDrugRegister.findUnique({
      where: {
        hospitalId_wardId_itemId_shiftDate_shiftName_registerScope: {
          hospitalId,
          wardId: input.storeId,
          itemId: input.itemId,
          shiftDate,
          shiftName,
          registerScope: 'pharmacy',
        },
      },
    });

    if (!regRow) {
      // Calculate opening balance from current live stock balance
      const stockBalance = await tx.stockMovement.aggregate({
        where: { hospitalId, locationId: input.storeId, itemId: input.itemId },
        _sum: { qty: true },
      });
      const openingBalance = Number(stockBalance._sum.qty ?? 0);

      regRow = await tx.controlledDrugRegister.create({
        data: {
          hospitalId,
          wardId: input.storeId,
          itemId: input.itemId,
          shiftDate,
          shiftName,
          registerScope: 'pharmacy',
          openingBalance: new Prisma.Decimal(openingBalance),
          closingBalance: new Prisma.Decimal(openingBalance),
          entries: [],
          checkedBy: [actor.sub],
        },
      });
    }

    // Compute updated balances
    const currentClosing = Number(regRow.closingBalance ?? regRow.openingBalance);
    let newClosing = currentClosing;
    let deltaReceived = 0;
    let deltaGiven = 0;
    let deltaWasted = 0;
    let deltaReturned = 0;

    if (input.transactionType === 'receipt') {
      newClosing += input.quantity;
      deltaReceived = input.quantity;
    } else if (input.transactionType === 'issue') {
      if (currentClosing < input.quantity) {
        throw Object.assign(
          new Error(`Insufficient controlled drug balance. Available: ${currentClosing}, Requested: ${input.quantity}`),
          { status: 400, code: 'INSUFFICIENT_CONTROLLED_STOCK' }
        );
      }
      newClosing -= input.quantity;
      deltaGiven = input.quantity;
    } else if (input.transactionType === 'waste') {
      newClosing -= input.quantity;
      deltaWasted = input.quantity;
    } else if (input.transactionType === 'return') {
      newClosing += input.quantity;
      deltaReturned = input.quantity;
    }

    const currentEntries = (regRow.entries as any[]) || [];
    const entryRecord = {
      id: `${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      transactionType: input.transactionType,
      quantity: input.quantity,
      batchNo: input.batchNo,
      balanceAfter: newClosing,
      patientId: input.patientId ?? null,
      doctorId: input.doctorId ?? null,
      dispensedBy: actor.sub,
      witnessedBy: witnessUserId,
      witnessRole,
      witnessTokenVerified: Boolean(witnessUserId),
      notes: input.notes ?? null,
      timestamp: new Date().toISOString(),
    };

    const updatedRow = await tx.controlledDrugRegister.update({
      where: { id: regRow.id },
      data: {
        received: { increment: deltaReceived },
        given: { increment: deltaGiven },
        wasted: { increment: deltaWasted },
        returned: { increment: deltaReturned },
        closingBalance: new Prisma.Decimal(newClosing),
        entries: [...currentEntries, entryRecord] as Prisma.InputJsonValue,
        checkedBy: {
          push: witnessUserId ? [witnessUserId] : [],
        },
      },
    });

    await audit({
      hospitalId,
      userId: actor.sub,
      module: 'pharmacy',
      entityId: regRow.id,
      action: 'CONTROLLED_DRUG_TRANSACTION',
      newValues: entryRecord,
    });

    return {
      registerId: updatedRow.id,
      transaction: entryRecord,
      balanceAfter: newClosing,
    };
  });
}

/**
 * Reconciles discrepancy between physical count and system balance in the Controlled Register (PART T4 Module 8).
 * Requires pharmacy_incharge authorization.
 */
export async function reconcileDiscrepancy(
  hospitalId: string,
  input: ReconcileDiscrepancyInput,
  actor: { sub: string; role: string; extraAccess?: string[] }
) {
  // Check incharge permissions
  const dbUser = await prisma.user.findFirst({ where: { id: actor.sub, hospitalId } });
  const userProfile = (dbUser?.profile as Record<string, any>) || {};
  const isIncharge =
    actor.role === 'admin' ||
    actor.role === 'super_admin' ||
    actor.role === 'pharmacy_incharge' ||
    (actor as any).subRole === 'pharmacy_incharge' ||
    dbUser?.subRole === 'pharmacy_incharge' ||
    Boolean(userProfile.is_incharge || userProfile.pharmacy_incharge) ||
    Boolean(actor.extraAccess?.includes('pharmacy_incharge'));

  if (!isIncharge) {
    throw Object.assign(
      new Error('Discrepancy resolution on controlled drugs requires pharmacy_incharge authorization.'),
      { status: 403, code: 'FORBIDDEN_INCHARGE_REQUIRED' }
    );
  }

  const shiftDate = new Date(input.shiftDate);
  let regRow = await prisma.controlledDrugRegister.findFirst({
    where: {
      hospitalId,
      wardId: input.storeId,
      itemId: input.itemId,
      shiftDate,
      registerScope: 'pharmacy',
      ...(input.shiftName ? { shiftName: input.shiftName } : {}),
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!regRow) {
    regRow = await prisma.controlledDrugRegister.findUniqueOrThrow({
      where: {
        hospitalId_wardId_itemId_shiftDate_shiftName_registerScope: {
          hospitalId,
          wardId: input.storeId,
          itemId: input.itemId,
          shiftDate,
          shiftName: input.shiftName ?? 'General Shift',
          registerScope: 'pharmacy',
        },
      },
    });
  }

  const systemClosing = Number(regRow.closingBalance ?? 0);
  const discrepancy = Number((input.countedBalance - systemClosing).toFixed(2));

  const updated = await prisma.controlledDrugRegister.update({
    where: { id: regRow.id },
    data: {
      countedBalance: new Prisma.Decimal(input.countedBalance),
      discrepancy: new Prisma.Decimal(discrepancy),
      discrepancyAction: `Reconciled by ${actor.sub}: ${input.actionNote}`,
      status: 'closed',
    },
  });

  await audit({
    hospitalId,
    userId: actor.sub,
    module: 'pharmacy',
    entityId: regRow.id,
    action: 'CONTROLLED_DISCREPANCY_RECONCILED',
    newValues: {
      systemBalance: systemClosing,
      countedBalance: input.countedBalance,
      discrepancy,
      actionNote: input.actionNote,
    },
  });

  return updated;
}

/**
 * Retrieves controlled drug register rows for a store & date.
 */
export async function getControlledRegister(
  hospitalId: string,
  query: GetControlledRegisterQueryInput
) {
  const where: Prisma.ControlledDrugRegisterWhereInput = {
    hospitalId,
    wardId: query.storeId,
    registerScope: 'pharmacy',
    ...(query.itemId ? { itemId: query.itemId } : {}),
    ...(query.date ? { shiftDate: new Date(query.date) } : {}),
  };

  return prisma.controlledDrugRegister.findMany({
    where,
    include: {
      item: true,
      ward: true,
    },
    orderBy: { shiftDate: 'desc' },
  });
}

/**
 * Generates statutory Controlled Drug Register PDF (PART T4 Module 8).
 */
export async function generateControlledRegisterPdf(
  hospitalId: string,
  storeId: string,
  date?: string
): Promise<Buffer> {
  const hospital = await prisma.hospital.findUniqueOrThrow({ where: { id: hospitalId } });
  const store = await prisma.location.findUniqueOrThrow({ where: { id: storeId } });

  const registerRows = await getControlledRegister(hospitalId, {
    storeId,
    date,
    format: 'json',
  });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 30, size: 'A4', layout: 'landscape' });
    const chunks: Buffer[] = [];

    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc.fontSize(16).text(hospital.name, { align: 'center' });
    doc.fontSize(13).text('STATUTORY CONTROLLED DRUG REGISTER (SCHEDULE X / NDPS)', {
      align: 'center',
    });
    doc.fontSize(10).text(`Store / Department: ${store.name} | Date: ${date ?? 'All Recorded Dates'}`, {
      align: 'center',
    });
    doc.moveDown(0.5);
    doc.strokeColor('#cccccc').moveTo(30, doc.y).lineTo(810, doc.y).stroke();
    doc.moveDown(0.5);

    // Table Header
    const yTop = doc.y;
    doc.fontSize(8);
    doc.text('Date', 30, yTop);
    doc.text('Drug Name', 90, yTop);
    doc.text('Batch', 200, yTop);
    doc.text('Tx Type', 260, yTop);
    doc.text('Qty', 310, yTop);
    doc.text('Bal After', 345, yTop);
    doc.text('Dispenser', 400, yTop);
    doc.text('Witness', 500, yTop);
    doc.text('Notes', 610, yTop);
    doc.moveDown(0.5);
    doc.strokeColor('#e0e0e0').moveTo(30, doc.y).lineTo(810, doc.y).stroke();
    doc.moveDown(0.3);

    // Rows
    for (const row of registerRows) {
      const entries = (row.entries as any[]) || [];
      for (const ent of entries) {
        const lineY = doc.y;
        doc.text(ent.timestamp.slice(0, 10), 30, lineY);
        doc.text(row.item.name, 90, lineY, { width: 105 });
        doc.text(ent.batchNo, 200, lineY);
        doc.text(ent.transactionType.toUpperCase(), 260, lineY);
        doc.text(String(ent.quantity), 310, lineY);
        doc.text(String(ent.balanceAfter), 345, lineY);
        doc.text(ent.dispensedBy.slice(0, 8), 400, lineY);
        doc.text(ent.witnessedBy ? `${ent.witnessedBy.slice(0, 8)} (OK)` : 'N/A', 500, lineY);
        doc.text(ent.notes ?? '-', 610, lineY, { width: 190 });
        doc.moveDown();
      }
    }

    doc.end();
  });
}
