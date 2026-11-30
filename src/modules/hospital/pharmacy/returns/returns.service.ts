import { Prisma } from '@prisma/client';
import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { hasValidClinicalRegistration } from '../../common/hospitalAuthorize';
import {
  OpdReturnInput,
  IpdReturnInput,
  AcceptWardReturnDocInput,
  SupplierReturnInput,
} from './returns.schemas';

/**
 * Finds or defaults to a quarantine store in the hospital.
 */
async function getQuarantineStore(hospitalId: string, fallbackStoreId: string) {
  const qStore = await prisma.location.findFirst({
    where: {
      hospitalId,
      locationType: 'store',
      status: 'active',
      attributes: { path: ['store_type'], equals: 'quarantine' },
    },
  });
  return qStore?.id ?? fallbackStoreId;
}

/**
 * Processes an OPD counter medicine return & cash drawer refund (PART T4 Module 7).
 */
export async function processOpdReturn(
  hospitalId: string,
  input: OpdReturnInput,
  actor: { sub: string; role: string; name?: string }
) {
  // 1. Statutory registration check
  const user = await prisma.user.findFirst({ where: { id: actor.sub, hospitalId } });
  if (!hasValidClinicalRegistration(user?.profile as any)) {
    throw Object.assign(
      new Error('Valid Pharmacy Council registration required to process prescription returns.'),
      { status: 403, code: 'CREDENTIAL_INVALID' }
    );
  }

  // 2. Fetch original bill
  const bill = await prisma.bill.findFirstOrThrow({
    where: { id: input.billId, hospitalId },
    include: { dispensation: true },
  });

  // 3. Return window validation
  const settingRow = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'pharmacy' } },
  });
  const pharmacyConfig = (settingRow?.value as Record<string, any>) ?? {};
  const returnPolicyDays = pharmacyConfig.return_policy_days ?? 15;

  const billAgeDays = Math.floor(
    (Date.now() - new Date(bill.createdAt).getTime()) / (24 * 3600 * 1000)
  );
  if (billAgeDays > returnPolicyDays) {
    throw Object.assign(
      new Error(`Return period expired. Hospital policy allows returns within ${returnPolicyDays} days.`),
      { status: 400, code: 'RETURN_POLICY_EXPIRED' }
    );
  }

  // 4. Verify open cash ledger
  let activeLedger = await prisma.cashLedger.findFirst({
    where: {
      hospitalId,
      userId: actor.sub,
      status: 'open',
      ...(input.counterId ? { counterId: input.counterId } : {}),
    },
  });

  if (!activeLedger && input.counterId) {
    activeLedger = await prisma.cashLedger.findFirst({
      where: { hospitalId, counterId: input.counterId, status: 'open' },
    });
  }

  if (!activeLedger) {
    throw Object.assign(
      new Error('Active open cash ledger shift is required to issue counter refunds.'),
      { status: 400, code: 'NO_OPEN_LEDGER' }
    );
  }

  // 5. Fetch items
  const itemIds = [...new Set(input.lines.map((l) => l.itemId))];
  const items = await prisma.item.findMany({
    where: { id: { in: itemIds }, hospitalId },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));
  const quarantineStoreId = await getQuarantineStore(hospitalId, input.storeId);

  // 6. Atomic transaction
  return prisma.$transaction(async (tx) => {
    let refundTotal = 0;
    const returnLinesSummary: any[] = [];

    for (const line of input.lines) {
      const item = itemMap.get(line.itemId);
      const rate = line.refundRate ?? 0;
      const lineRefund = Number((line.qty * rate).toFixed(2));
      refundTotal += lineRefund;

      const targetStoreId = line.condition === 'good' ? input.storeId : quarantineStoreId;
      const movementType = line.condition === 'good' ? 'return_in' : 'quarantine_in';

      // Insert return stock movement
      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: line.itemId,
          locationId: targetStoreId,
          batchNo: line.batchNo,
          qty: new Prisma.Decimal(line.qty), // Positive: returned into store
          rate: new Prisma.Decimal(rate),
          movementType,
          referenceType: 'bill_return',
          referenceId: bill.id,
          reason: `OPD Return: ${input.reason} (${line.condition})`.slice(0, 60),
          createdBy: actor.sub,
        },
      });

      returnLinesSummary.push({
        itemId: line.itemId,
        itemName: item?.name ?? '',
        batchNo: line.batchNo,
        qty: line.qty,
        rate,
        lineTotal: lineRefund,
        condition: line.condition,
        storedAt: targetStoreId === quarantineStoreId ? 'Quarantine' : 'Active Stock',
      });
    }

    // Record refund payment against the cash drawer
    const refundNo = await getNextSequenceNumber(hospitalId, 'refund');
    const payment = await tx.payment.create({
      data: {
        hospitalId,
        paymentNo: refundNo,
        paymentType: 'refund',
        billId: bill.id,
        patientId: bill.patientId,
        encounterId: bill.encounterId,
        amount: new Prisma.Decimal(refundTotal),
        cashAmount: new Prisma.Decimal(refundTotal),
        splits: [{ mode: 'cash', amount: refundTotal }],
        counterId: activeLedger.counterId,
        ledgerId: activeLedger.id,
        remarks: `OPD Return & Refund: ${input.reason}`,
        status: 'done',
        createdBy: actor.sub,
      },
    });

    // Update bill totals to record refund
    const billTotals = (bill.totals as Record<string, any>) || {};
    const priorRefunded = Number(billTotals.refunded ?? 0);
    const updatedRefunded = Number((priorRefunded + refundTotal).toFixed(2));

    await tx.bill.update({
      where: { id: bill.id },
      data: {
        totals: {
          ...billTotals,
          refunded: updatedRefunded,
        },
      },
    });

    await audit({
      hospitalId,
      userId: actor.sub,
      module: 'pharmacy',
      entityId: bill.id,
      action: 'OPD_RETURN_REFUND',
      newValues: {
        refundNo,
        refundTotal,
        itemsCount: input.lines.length,
      },
    });

    return {
      billNo: bill.billNo,
      refundNo,
      refundTotal,
      lines: returnLinesSummary,
      payment,
    };
  });
}

/**
 * Generates a Credit Note PDF for an OPD pharmacy return.
 */
export async function generateCreditNotePdf(
  hospitalId: string,
  refundNo: string,
  returnDetails: any
): Promise<Buffer> {
  const hospital = await prisma.hospital.findUniqueOrThrow({ where: { id: hospitalId } });
  const hConfig = (hospital.config as Record<string, any>) || {};

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc.fontSize(16).text(hospital.name, { align: 'center' });
    doc.fontSize(9).text(hConfig.address || 'Hospital Address', { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(14).text('CREDIT NOTE / RETURN VOUCHER', { align: 'center' });
    doc.moveDown(0.5);
    doc.strokeColor('#cccccc').moveTo(40, doc.y).lineTo(555, doc.y).stroke();
    doc.moveDown(0.5);

    // Details
    doc.fontSize(10);
    doc.text(`Credit Note No: ${refundNo}`);
    doc.text(`Original Bill No: ${returnDetails.billNo}`);
    doc.text(`Date: ${new Date().toLocaleDateString('en-IN')}`);
    doc.text(`Return Reason: ${returnDetails.reason ?? 'Medicine Return'}`);
    doc.moveDown();

    // Table Header
    const yTop = doc.y;
    doc.text('Item Description', 40, yTop);
    doc.text('Batch', 260, yTop);
    doc.text('Qty', 350, yTop);
    doc.text('Rate', 420, yTop);
    doc.text('Amount (₹)', 480, yTop);
    doc.moveDown(0.5);
    doc.strokeColor('#e0e0e0').moveTo(40, doc.y).lineTo(555, doc.y).stroke();
    doc.moveDown(0.3);

    // Lines
    for (const line of returnDetails.lines || []) {
      const lineY = doc.y;
      doc.text(line.itemName, 40, lineY, { width: 210 });
      doc.text(line.batchNo, 260, lineY);
      doc.text(String(line.qty), 350, lineY);
      doc.text(Number(line.rate).toFixed(2), 420, lineY);
      doc.text(Number(line.lineTotal).toFixed(2), 480, lineY);
      doc.moveDown();
    }

    doc.moveDown(0.5);
    doc.strokeColor('#cccccc').moveTo(40, doc.y).lineTo(555, doc.y).stroke();
    doc.moveDown(0.5);

    // Totals
    doc.fontSize(12).text(`Total Refund: ₹${Number(returnDetails.refundTotal).toFixed(2)}`, {
      align: 'right',
    });
    doc.moveDown(2);
    doc.fontSize(9).text('Pharmacist Signature: _________________________', 40, doc.y);
    doc.text('Customer Signature: _________________________', 340, doc.y);

    doc.end();
  });
}

/**
 * Processes an IPD ward return of unadministered medicines (PART T4 Module 7).
 * Inserts negative charges to the running bill and updates discharge tracker milestone.
 */
export async function processIpdReturn(
  hospitalId: string,
  input: IpdReturnInput,
  actor: { sub: string; role: string; name?: string }
) {
  const user = await prisma.user.findFirst({ where: { id: actor.sub, hospitalId } });
  if (!hasValidClinicalRegistration(user?.profile as any)) {
    throw Object.assign(
      new Error('Valid Pharmacy Council registration required to process ward medicine returns.'),
      { status: 403, code: 'CREDENTIAL_INVALID' }
    );
  }

  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: input.encounterId, hospitalId },
  });

  const itemIds = [...new Set(input.lines.map((l) => l.itemId))];
  const items = await prisma.item.findMany({
    where: { id: { in: itemIds }, hospitalId },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));
  const quarantineStoreId = await getQuarantineStore(hospitalId, input.storeId);

  return prisma.$transaction(async (tx) => {
    // 1. Create return StockDocument (return_to_store)
    const docNo = await getNextSequenceNumber(hospitalId, 'stock_return');
    const returnDoc = await tx.stockDocument.create({
      data: {
        hospitalId,
        docType: 'return_to_store',
        docNo,
        toLocationId: input.storeId,
        lines: input.lines as Prisma.InputJsonValue,
        status: 'posted',
        createdBy: actor.sub,
      },
    });

    const negativeCharges: any[] = [];
    let totalReturnCredit = 0;

    // 2. Loop lines: emit StockMovements and post negative Charges
    for (let idx = 0; idx < input.lines.length; idx++) {
      const line = input.lines[idx];
      const item = itemMap.get(line.itemId);
      const lineGross = Number((line.qty * line.rate).toFixed(2));
      totalReturnCredit += lineGross;

      const targetStoreId = line.condition === 'good' ? input.storeId : quarantineStoreId;
      const movementType = line.condition === 'good' ? 'return_in' : 'quarantine_in';

      // Restock inventory
      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: line.itemId,
          locationId: targetStoreId,
          batchNo: line.batchNo,
          qty: new Prisma.Decimal(line.qty), // Positive: returned into store
          rate: new Prisma.Decimal(line.rate),
          movementType,
          referenceType: 'stock_document',
          referenceId: returnDoc.id,
          reason: `IPD Ward Return: ${input.reason} (${line.condition})`.slice(0, 60),
          createdBy: actor.sub,
        },
      });

      // Insert negative charge to running bill (CHECK: gross >= 0 OR source_type = 'pharmacy_return')
      const negCharge = await tx.charge.create({
        data: {
          hospitalId,
          encounterId: input.encounterId,
          patientId: input.patientId,
          sourceType: 'pharmacy_return',
          sourceId: returnDoc.id,
          sourceRef: String(idx),
          serviceCode: item?.code ?? '',
          serviceName: `Return: ${item?.name ?? 'Medicine'}`,
          serviceDate: new Date(),
          qty: new Prisma.Decimal(-line.qty), // Negative quantity
          rate: new Prisma.Decimal(line.rate),
          gross: new Prisma.Decimal(-lineGross), // Negative gross
          net: new Prisma.Decimal(-lineGross), // Negative net
          patientShare: new Prisma.Decimal(-lineGross), // Negative patient share
          payerShare: new Prisma.Decimal(0),
          gstPercent: new Prisma.Decimal(Number(item?.gstPercent ?? 0)),
          status: 'unbilled',
          postedBy: actor.sub,
        },
      });
      negativeCharges.push(negCharge);
    }

    // 3. Update IPD discharge tracker milestone: pharmacy_returns_done = true
    const currentDischarge = (encounter.discharge as Record<string, any>) || {};
    const milestones = currentDischarge.milestones || {};

    await tx.encounter.update({
      where: { id: encounter.id },
      data: {
        discharge: {
          ...currentDischarge,
          milestones: {
            ...milestones,
            pharmacy_returns_done: true,
            pharmacy_returns_at: new Date().toISOString(),
            pharmacy_returns_by: actor.sub,
          },
        },
      },
    });

    await audit({
      hospitalId,
      userId: actor.sub,
      module: 'pharmacy',
      entityId: returnDoc.id,
      action: 'IPD_WARD_RETURN',
      newValues: {
        docNo,
        encounterId: input.encounterId,
        totalReturnCredit,
        negativeChargesCount: negativeCharges.length,
      },
    });

    return {
      returnDoc,
      totalReturnCredit,
      negativeChargesCount: negativeCharges.length,
      negativeCharges,
      milestoneUpdated: true,
    };
  });
}

/**
 * Looks up an original bill for OPD return eligibility and remaining returnable quantities.
 */
export async function lookupBillForReturn(
  hospitalId: string,
  filter: { billNo?: string; billId?: string }
) {
  const bill = await prisma.bill.findFirst({
    where: {
      hospitalId,
      ...(filter.billId ? { id: filter.billId } : {}),
      ...(filter.billNo ? { billNo: filter.billNo } : {}),
    },
    include: {
      dispensation: true,
      patient: {
        select: {
          id: true,
          fullName: true,
          patientNo: true,
          mobile: true,
          gender: true,
        },
      },
      payments: true,
    },
  });

  if (!bill) {
    throw Object.assign(
      new Error(`Bill not found with ${filter.billNo ? `billNo "${filter.billNo}"` : `id "${filter.billId}"`}.`),
      { status: 404, code: 'BILL_NOT_FOUND' }
    );
  }

  // Hospital return policy
  const settingRow = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'pharmacy' } },
  });
  const pharmacyConfig = (settingRow?.value as Record<string, any>) ?? {};
  const returnPolicyDays = pharmacyConfig.return_policy_days ?? 15;

  const billAgeDays = Math.floor(
    (Date.now() - new Date(bill.createdAt).getTime()) / (24 * 3600 * 1000)
  );
  const isPolicyExpired = billAgeDays > returnPolicyDays;

  // Retrieve any previously recorded return stock movements for this bill
  const returnMovements = await prisma.stockMovement.findMany({
    where: {
      hospitalId,
      referenceType: 'bill_return',
      referenceId: bill.id,
    },
  });

  const returnedMap = new Map<string, number>();
  for (const mv of returnMovements) {
    const key = `${mv.itemId}:${mv.batchNo}`;
    returnedMap.set(key, (returnedMap.get(key) || 0) + Number(mv.qty));
  }

  const dispensationLines = (bill.dispensation?.lines as any[]) || [];
  const lines = dispensationLines.map((line: any) => {
    const key = `${line.itemId}:${line.batchNo}`;
    const returnedQty = returnedMap.get(key) || 0;
    const billedQty = Number(line.qty ?? 0);
    const returnableQty = Math.max(0, Number((billedQty - returnedQty).toFixed(2)));

    return {
      itemId: line.itemId,
      itemName: line.itemName ?? '',
      batchNo: line.batchNo,
      expiryDate: line.expiryDate ?? null,
      billedQty,
      returnedQty,
      returnableQty,
      mrp: Number(line.mrp ?? 0),
      unitPrice: Number(line.unitPrice ?? line.mrp ?? 0),
      gstPercent: Number(line.gstPercent ?? 0),
      isReturnable: !isPolicyExpired && returnableQty > 0,
    };
  });

  return {
    billId: bill.id,
    billNo: bill.billNo,
    billDate: bill.createdAt,
    billType: bill.billType,
    status: bill.status,
    patient: bill.patient,
    customer: bill.customer,
    storeId: bill.dispensation?.storeId,
    totals: bill.totals,
    returnPolicyDays,
    billAgeDays,
    isPolicyExpired,
    lines,
  };
}

/**
 * Lists pending ward medicine returns submitted for pharmacy acceptance.
 */
export async function listPendingWardReturns(hospitalId: string, storeId?: string) {
  return prisma.stockDocument.findMany({
    where: {
      hospitalId,
      docType: { in: ['return_to_store', 'requisition'] },
      status: { in: ['pending', 'submitted', 'draft'] },
      ...(storeId ? { toLocationId: storeId } : {}),
    },
    include: {
      fromLocation: { select: { id: true, name: true, code: true, locationType: true } },
      toLocation: { select: { id: true, name: true, code: true, locationType: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

/**
 * Accepts a pending ward return document, restocks inventory, and reverses patient charges.
 */
export async function acceptWardReturnDoc(
  hospitalId: string,
  docId: string,
  input: AcceptWardReturnDocInput,
  actor: { sub: string; role: string; name?: string }
) {
  const user = await prisma.user.findFirst({ where: { id: actor.sub, hospitalId } });
  if (!hasValidClinicalRegistration(user?.profile as any)) {
    throw Object.assign(
      new Error('Valid Pharmacy Council registration required to process ward medicine returns.'),
      { status: 403, code: 'CREDENTIAL_INVALID' }
    );
  }

  const doc = await prisma.stockDocument.findFirstOrThrow({
    where: { id: docId, hospitalId },
  });

  if (doc.status === 'posted') {
    throw Object.assign(
      new Error(`Ward return document ${doc.docNo} has already been accepted/posted.`),
      { status: 400, code: 'ALREADY_ACCEPTED' }
    );
  }

  const targetStoreId = input.storeId || doc.toLocationId;
  if (!targetStoreId) {
    throw Object.assign(
      new Error('Target pharmacy store ID is required to accept ward return.'),
      { status: 400, code: 'STORE_REQUIRED' }
    );
  }

  const linesToProcess =
    input.lines && input.lines.length > 0 ? input.lines : ((doc.lines as any[]) || []);

  if (linesToProcess.length === 0) {
    throw Object.assign(
      new Error('No medicine return lines found in the document to process.'),
      { status: 400, code: 'NO_LINES' }
    );
  }

  const itemIds = [...new Set(linesToProcess.map((l: any) => l.itemId))];
  const items = await prisma.item.findMany({
    where: { id: { in: itemIds }, hospitalId },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));
  const quarantineStoreId = await getQuarantineStore(hospitalId, targetStoreId);

  // Encounter link (from doc totals or attributes)
  const docTotals = (doc.totals as Record<string, any>) || {};
  const docAttrs = (doc as any).attributes || {};
  const encounterId = docTotals.encounterId || docAttrs.encounterId;
  const patientId = docTotals.patientId || docAttrs.patientId;

  return prisma.$transaction(async (tx) => {
    let totalReturnCredit = 0;
    const negativeCharges: any[] = [];

    for (let idx = 0; idx < linesToProcess.length; idx++) {
      const line = linesToProcess[idx];
      const item = itemMap.get(line.itemId);
      const itemAttrs = (item?.attributes as Record<string, any>) || {};
      const rate = line.rate ?? Number(itemAttrs.mrp ?? itemAttrs.rate ?? 0);
      const lineGross = Number((line.qty * rate).toFixed(2));
      totalReturnCredit += lineGross;

      const condition = line.condition || 'good';
      const destStoreId = condition === 'good' ? targetStoreId : quarantineStoreId;
      const movementType = condition === 'good' ? 'return_in' : 'quarantine_in';

      // Restock inventory
      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: line.itemId,
          locationId: destStoreId,
          batchNo: line.batchNo,
          qty: new Prisma.Decimal(line.qty),
          rate: new Prisma.Decimal(rate),
          movementType,
          referenceType: 'stock_document',
          referenceId: doc.id,
          reason: `Ward Return Accepted: ${input.notes || doc.docNo} (${condition})`.slice(0, 60),
          createdBy: actor.sub,
        },
      });

      // If inpatient encounter is known, post negative charge to running bill
      if (encounterId) {
        const negCharge = await tx.charge.create({
          data: {
            hospitalId,
            encounterId,
            patientId,
            sourceType: 'pharmacy_return',
            sourceId: doc.id,
            sourceRef: String(idx),
            serviceCode: item?.code ?? '',
            serviceName: `Return: ${item?.name ?? 'Medicine'}`,
            serviceDate: new Date(),
            qty: new Prisma.Decimal(-line.qty),
            rate: new Prisma.Decimal(rate),
            gross: new Prisma.Decimal(-lineGross),
            net: new Prisma.Decimal(-lineGross),
            patientShare: new Prisma.Decimal(-lineGross),
            payerShare: new Prisma.Decimal(0),
            gstPercent: new Prisma.Decimal(Number(item?.gstPercent ?? 0)),
            status: 'unbilled',
            postedBy: actor.sub,
          },
        });
        negativeCharges.push(negCharge);
      }
    }

    // Update document status
    const updatedDoc = await tx.stockDocument.update({
      where: { id: doc.id },
      data: {
        status: 'posted',
        updatedBy: actor.sub,
        totals: {
          ...docTotals,
          totalReturnCredit,
          acceptedAt: new Date().toISOString(),
          acceptedBy: actor.sub,
        },
      },
    });

    // Update IPD discharge milestone if encounterId exists
    if (encounterId) {
      const encounter = await tx.encounter.findUnique({ where: { id: encounterId } });
      if (encounter) {
        const currentDischarge = (encounter.discharge as Record<string, any>) || {};
        const milestones = currentDischarge.milestones || {};
        await tx.encounter.update({
          where: { id: encounterId },
          data: {
            discharge: {
              ...currentDischarge,
              milestones: {
                ...milestones,
                pharmacy_returns_done: true,
                pharmacy_returns_at: new Date().toISOString(),
                pharmacy_returns_by: actor.sub,
              },
            },
          },
        });
      }
    }

    await audit({
      hospitalId,
      userId: actor.sub,
      module: 'pharmacy',
      entityId: doc.id,
      action: 'ACCEPT_WARD_RETURN_DOC',
      newValues: {
        docNo: doc.docNo,
        totalReturnCredit,
        linesCount: linesToProcess.length,
      },
    });

    return {
      doc: updatedDoc,
      totalReturnCredit,
      negativeChargesCount: negativeCharges.length,
      negativeCharges,
      milestoneUpdated: Boolean(encounterId),
    };
  });
}

/**
 * Processes a return to vendor/supplier for expired, damaged, or recalled goods.
 * Issues supplier_return_out movements and generates a debit note reference.
 */
export async function processSupplierReturn(
  hospitalId: string,
  input: SupplierReturnInput,
  actor: { sub: string; role: string; name?: string }
) {
  // Validate supplier party exists
  const party = await prisma.party.findFirst({
    where: { id: input.supplierId, hospitalId },
  });
  if (!party) {
    throw Object.assign(
      new Error(`Supplier party with ID "${input.supplierId}" not found.`),
      { status: 404, code: 'SUPPLIER_NOT_FOUND' }
    );
  }

  // Validate store exists
  const store = await prisma.location.findFirst({
    where: { id: input.storeId, hospitalId, locationType: 'store' },
  });
  if (!store) {
    throw Object.assign(
      new Error(`Store location with ID "${input.storeId}" not found.`),
      { status: 404, code: 'STORE_NOT_FOUND' }
    );
  }

  const itemIds = [...new Set(input.lines.map((l) => l.itemId))];
  const items = await prisma.item.findMany({
    where: { id: { in: itemIds }, hospitalId },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  return prisma.$transaction(async (tx) => {
    // 1. Verify available stock for each line
    for (const line of input.lines) {
      const balanceAgg = await tx.stockMovement.aggregate({
        where: {
          hospitalId,
          itemId: line.itemId,
          locationId: input.storeId,
          batchNo: line.batchNo,
        },
        _sum: { qty: true },
      });
      const currentStock = Number(balanceAgg._sum.qty ?? 0);
      if (currentStock < line.qty) {
        const item = itemMap.get(line.itemId);
        throw Object.assign(
          new Error(
            `Insufficient stock to return "${item?.name ?? line.itemId}" (Batch: ${line.batchNo}). Available: ${currentStock}, Requested: ${line.qty}`
          ),
          { status: 400, code: 'INSUFFICIENT_STOCK' }
        );
      }
    }

    const docNo = await getNextSequenceNumber(hospitalId, 'stock_return');
    const debitNoteNo = `DN-${new Date().toISOString().slice(0, 7).replace('-', '')}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;

    let totalDebitAmount = 0;
    const enrichedLines = [];

    for (const line of input.lines) {
      const item = itemMap.get(line.itemId);
      const itemAttrs = (item?.attributes as Record<string, any>) || {};
      const rate = line.rate ?? Number(itemAttrs.rate ?? itemAttrs.mrp ?? 0);
      const lineTotal = Number((line.qty * rate).toFixed(2));
      totalDebitAmount += lineTotal;

      enrichedLines.push({
        itemId: line.itemId,
        itemCode: item?.code ?? '',
        itemName: item?.name ?? '',
        batchNo: line.batchNo,
        qty: line.qty,
        rate,
        lineTotal,
        condition: line.condition ?? 'expired',
        reason: line.reason ?? input.reason,
      });

      // Create negative movement out of store
      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: line.itemId,
          locationId: input.storeId,
          batchNo: line.batchNo,
          qty: new Prisma.Decimal(-line.qty),
          rate: new Prisma.Decimal(rate),
          movementType: 'supplier_return_out',
          referenceType: 'supplier_return',
          reason: `Supplier Return: ${input.reason} (${line.condition})`.slice(0, 60),
          createdBy: actor.sub,
        },
      });
    }

    const doc = await tx.stockDocument.create({
      data: {
        hospitalId,
        docType: 'return_to_supplier',
        docNo,
        fromLocationId: input.storeId,
        partyId: input.supplierId,
        lines: enrichedLines as Prisma.InputJsonValue,
        totals: {
          totalDebitAmount,
          debitNoteNo,
          totalItems: enrichedLines.length,
          supplierInvoiceNo: input.supplierInvoiceNo ?? null,
        },
        status: 'posted',
        createdBy: actor.sub,
      },
    });

    await audit({
      hospitalId,
      userId: actor.sub,
      module: 'pharmacy',
      entityId: doc.id,
      action: 'SUPPLIER_RETURN',
      newValues: {
        docNo,
        debitNoteNo,
        supplierId: input.supplierId,
        totalDebitAmount,
        linesCount: enrichedLines.length,
      },
    });

    return {
      documentId: doc.id,
      docNo,
      debitNoteNo,
      supplierName: party.name,
      totalDebitAmount,
      lines: enrichedLines,
    };
  });
}

