import { Prisma } from '@prisma/client';
import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { lockAndVerifyStock } from '../../core/stock/stock.service';
import { hasValidClinicalRegistration } from '../../common/hospitalAuthorize';
import { validateCoupon, redeemCoupon } from '../../reception/coupons/coupons.service';
import { releasePrescriptionLock } from '../prescriptions/prescriptions.service';
import {
  PreviewSaleInput,
  SellPrescriptionInput,
  CancelBillInput,
  ListBillsQueryInput,
} from './billing.schemas';

/**
 * Calculates pricing, GST, discounts, and round-off for a prospective sale.
 */
export async function previewSale(hospitalId: string, input: PreviewSaleInput) {
  // 1. Fetch pharmacy settings for tax & round-off
  const settingRow = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'pharmacy' } },
  });
  const pharmacyConfig = (settingRow?.value as Record<string, any>) ?? {};
  const roundOffRule = pharmacyConfig.round_off ?? 'nearest_1';

  // 2. Fetch items
  const itemIds = [...new Set(input.lines.map((l) => l.itemId))];
  const items = await prisma.item.findMany({
    where: { hospitalId, id: { in: itemIds } },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  // 3. Fetch latest stock movements or balances to resolve MRP & purchase rates for batches
  const batchDetails = await prisma.$queryRawUnsafe<any[]>(
    `SELECT item_id AS "itemId", batch_no AS "batchNo",
            to_char(expiry_date, 'YYYY-MM-DD') AS "expiryDate",
            COALESCE(mrp, 0)::float AS mrp,
            COALESCE(purchase_rate, 0)::float AS "purchaseRate",
            schedule
     FROM stock_balances_view
     WHERE hospital_id = $1::uuid
       AND store_id = $2::uuid
       AND item_id = ANY($3::uuid[])`,
    hospitalId,
    input.storeId,
    itemIds
  );

  const batchMap = new Map<string, any>(); // key: itemId:batchNo
  batchDetails.forEach((b) => batchMap.set(`${b.itemId}:${b.batchNo}`, b));

  let subtotal = 0;
  let totalDiscount = 0;
  let totalTaxable = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalNet = 0;

  const lines = input.lines.map((line) => {
    const item = itemMap.get(line.itemId);
    if (!item) {
      throw Object.assign(new Error(`Item not found with ID ${line.itemId}`), {
        status: 404,
        code: 'ITEM_NOT_FOUND',
      });
    }

    const batch = batchMap.get(`${line.itemId}:${line.batchNo}`);
    const unitMrp = line.mrp ?? batch?.mrp ?? 0;
    const purchaseRate = line.purchaseRate ?? batch?.purchaseRate ?? 0;
    const gstPercent = Number(item.gstPercent ?? 12);
    const discPercent = line.discountPercent ?? 0;

    const gross = Number((line.qty * unitMrp).toFixed(2));
    const discAmt = Number(((gross * discPercent) / 100).toFixed(2));
    const lineNet = Number((gross - discAmt).toFixed(2));

    // Reverse GST calculation from MRP (inclusive of GST)
    const lineTaxable = Number((lineNet / (1 + gstPercent / 100)).toFixed(2));
    const lineTax = Number((lineNet - lineTaxable).toFixed(2));
    const lineCgst = Number((lineTax / 2).toFixed(2));
    const lineSgst = lineCgst; // Intra-state GST has equal CGST and SGST split

    subtotal += gross;
    totalDiscount += discAmt;
    totalTaxable += lineTaxable;
    totalCgst += lineCgst;
    totalSgst += lineSgst;
    totalNet += lineNet;

    const itemAttrs = (item.attributes as any) || {};

    return {
      orderId: line.orderId ?? null,
      itemId: item.id,
      itemCode: item.code,
      itemName: item.name,
      brand: itemAttrs.brand ?? item.name,
      generic: itemAttrs.generic ?? '',
      batchNo: line.batchNo,
      expiryDate: batch?.expiryDate ?? null,
      qty: line.qty,
      mrp: unitMrp,
      purchaseRate,
      discountPercent: discPercent,
      discountAmount: discAmt,
      taxable: lineTaxable,
      gstPercent,
      cgstPercent: gstPercent / 2,
      cgstAmount: lineCgst,
      sgstPercent: gstPercent / 2,
      sgstAmount: lineSgst,
      lineTotal: lineNet,
      schedule: batch?.schedule ?? itemAttrs.schedule ?? 'OTC',
      hsn: item.hsn ?? '3004',
      otcAllowed: Boolean(itemAttrs.otc_allowed),
    };
  });

  // Coupon discount
  let couponDiscount = 0;
  if (input.couponCode) {
    const couponValidation = await validateCoupon(hospitalId, {
      code: input.couponCode,
      billAmount: totalNet,
      patientId: input.patientId,
    });
    if (couponValidation.valid) {
      couponDiscount = couponValidation.calculatedDiscount;
      totalNet = Math.max(0, totalNet - couponDiscount);
    }
  }

  // Round-off calculation
  let finalNet = totalNet;
  let roundOff = 0;
  if (roundOffRule === 'nearest_1') {
    finalNet = Math.round(totalNet);
    roundOff = Number((finalNet - totalNet).toFixed(2));
  }

  return {
    lines,
    totals: {
      subtotal: Number(subtotal.toFixed(2)),
      discount: Number(totalDiscount.toFixed(2)),
      couponDiscount: Number(couponDiscount.toFixed(2)),
      taxable: Number(totalTaxable.toFixed(2)),
      cgst: Number(totalCgst.toFixed(2)),
      sgst: Number(totalSgst.toFixed(2)),
      roundOff,
      net: finalNet,
    },
  };
}

/**
 * Executes atomic sale, dispensation, billing, payments, and stock movements (PART T4 Module 4).
 */
export async function executeSale(
  hospitalId: string,
  input: SellPrescriptionInput,
  actor: { sub: string; role: string; name?: string; clinicalRegNo?: string }
) {
  // 1. Preview and validate pricing
  const preview = await previewSale(hospitalId, {
    storeId: input.storeId,
    lines: input.lines,
    couponCode: input.couponCode,
    patientId: input.patientId,
  });

  // 2. Credential Check:
  // If any item is not OTC, user must be a credentialed pharmacist
  const settingRow = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'pharmacy' } },
  });
  const pharmacyConfig = (settingRow?.value as Record<string, any>) ?? {};
  const otcByNonPharmacist = pharmacyConfig.otc_by_non_pharmacist === 'yes';

  // 2a. Schedule compliance check (Drugs & Cosmetics Act)
  if (input.kind === 'otc') {
    const nonOtcLine = preview.lines.find(
      (l) => l.schedule && ['H', 'H1', 'X', 'NARCOTIC'].includes(l.schedule.toUpperCase())
    );
    if (nonOtcLine) {
      throw Object.assign(
        new Error(
          `Schedule ${nonOtcLine.schedule} drug "${nonOtcLine.itemName}" cannot be sold Over-The-Counter (OTC). A doctor's prescription is legally required.`
        ),
        { status: 400, code: 'SCHEDULE_COMPLIANCE_VIOLATION' }
      );
    }
  }

  if (input.kind === 'walkin') {
    const hasScheduledDrug = preview.lines.some(
      (l) => l.schedule && ['H', 'H1', 'X', 'NARCOTIC'].includes(l.schedule.toUpperCase())
    );
    if (hasScheduledDrug && (!input.outsidePrescriber?.name || !input.outsidePrescriber?.registrationNo)) {
      throw Object.assign(
        new Error(
          'Doctor name and Medical Council registration number are legally required to dispense Schedule H/H1/X drugs for walk-in prescriptions.'
        ),
        { status: 400, code: 'SCHEDULED_PRESCRIBER_REQUIRED' }
      );
    }
  }

  // 2b. Discount approval policy
  const maxDiscountWithoutApproval = Number(pharmacyConfig.max_discount_without_approval ?? 15);
  const maxLineDiscount = Math.max(...preview.lines.map((l) => l.discountPercent ?? 0), 0);
  if (maxLineDiscount > maxDiscountWithoutApproval) {
    const isSupervisor = ['admin', 'super_admin', 'incharge', 'pharmacist_incharge'].includes(actor.role);
    if (!isSupervisor && !input.supervisorOverrideToken && !input.discountReason) {
      throw Object.assign(
        new Error(
          `Discounts exceeding ${maxDiscountWithoutApproval}% require supervisor approval, override token, or documented discount reason.`
        ),
        { status: 403, code: 'DISCOUNT_APPROVAL_REQUIRED' }
      );
    }
  }

  // 2c. Credential Check:
  const hasPrescriptionItem = preview.lines.some(
    (l) => !l.otcAllowed || (l.schedule && l.schedule !== 'OTC' && l.schedule !== 'none')
  );

  if (hasPrescriptionItem || (!otcByNonPharmacist && actor.role !== 'pharmacist')) {
    const user = await prisma.user.findUnique({
      where: { id: actor.sub },
      select: { profile: true },
    });
    if (!hasValidClinicalRegistration(user?.profile as any)) {
      throw Object.assign(
        new Error(
          'Active Pharmacy Council registration number with a future expiration date is required to dispense or bill prescription medicines.'
        ),
        { status: 403, code: 'CREDENTIAL_INVALID' }
      );
    }
  }

  // 3. Find active open cash ledger for actor (or active shift on the counter)
  let activeLedger = await prisma.cashLedger.findFirst({
    where: {
      hospitalId,
      userId: actor.sub,
      status: 'open',
      ...(input.counterId ? { counterId: input.counterId } : {}),
    },
    include: { counter: true },
  });

  if (!activeLedger && input.counterId) {
    activeLedger = await prisma.cashLedger.findFirst({
      where: {
        hospitalId,
        counterId: input.counterId,
        status: 'open',
      },
      include: { counter: true },
    });
  }

  if (!activeLedger) {
    throw Object.assign(
      new Error('No open cash ledger shift found for this counter. Please start your shift first.'),
      { status: 400, code: 'NO_OPEN_LEDGER' }
    );
  }

  // 4. Validate payment total matches net
  const totalPaid = input.payments.reduce((s, p) => s + p.amount, 0);
  if (Math.abs(totalPaid - preview.totals.net) > 0.05) {
    throw Object.assign(
      new Error(`Total paid (₹${totalPaid}) does not match bill net amount (₹${preview.totals.net}).`),
      { status: 400, code: 'PAYMENT_AMOUNT_MISMATCH' }
    );
  }

  // 5. Sequence numbers
  const dispenseNo = await getNextSequenceNumber(hospitalId, 'dispensation');
  const billNo = await getNextSequenceNumber(hospitalId, 'bill');
  const paymentNos: string[] = [];
  for (let i = 0; i < input.payments.length; i++) {
    paymentNos.push(await getNextSequenceNumber(hospitalId, 'receipt'));
  }

  // 6. Map bill_type & resolve encounter
  let resolvedEncounterId = input.encounterId ?? null;
  if (!resolvedEncounterId && input.prescriptionNo) {
    const medOrder = await prisma.medicationOrder.findFirst({
      where: { hospitalId, prescriptionNo: input.prescriptionNo },
      select: { encounterId: true, patientId: true },
    });
    if (medOrder?.encounterId) {
      resolvedEncounterId = medOrder.encounterId;
      if (!input.patientId && medOrder.patientId) {
        input.patientId = medOrder.patientId;
      }
    }
  }
  if (!resolvedEncounterId && input.patientId) {
    const latestEncounter = await prisma.encounter.findFirst({
      where: { hospitalId, patientId: input.patientId },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    if (latestEncounter) {
      resolvedEncounterId = latestEncounter.id;
    }
  }

  let billType = 'pharmacy_rx';
  if (input.kind === 'walkin') billType = 'pharmacy_walkin';
  else if (input.kind === 'otc') billType = 'otc';
  else if (input.kind === 'staff') billType = 'pharmacy_staff';
  else if (!resolvedEncounterId) billType = 'pharmacy_walkin';

  const txResult = await prisma.$transaction(async (tx) => {
    // A. Concurrency Lock & Verify Stock for each line
    for (const line of preview.lines) {
      await lockAndVerifyStock(tx, hospitalId, input.storeId, line.itemId, line.batchNo, line.qty);
    }

    // B. Create Dispensation Record (Immutable)
    const dispensation = await tx.dispensation.create({
      data: {
        hospitalId,
        dispenseNo,
        kind: input.kind,
        storeId: input.storeId,
        patientId: input.patientId ?? null,
        encounterId: resolvedEncounterId,
        prescriptionNo: input.prescriptionNo ?? null,
        customer: (input.customer ?? null) as Prisma.InputJsonValue,
        lines: preview.lines as Prisma.InputJsonValue,
        dispensedBy: actor.sub,
        status: 'completed',
        chargesPosted: false,
      },
    });

    // C. Create Bill Record
    const bill = await tx.bill.create({
      data: {
        hospitalId,
        billNo,
        billType,
        dispensationId: dispensation.id,
        patientId: input.patientId ?? null,
        encounterId: resolvedEncounterId,
        customer: (input.customer ?? null) as Prisma.InputJsonValue,
        outsidePrescriber: (input.outsidePrescriber ?? null) as Prisma.InputJsonValue,
        totals: {
          ...preview.totals,
          paid: totalPaid,
          balance: 0,
        } as Prisma.InputJsonValue,
        status: 'paid',
        counterId: activeLedger.counterId,
        ledgerId: activeLedger.id,
        locked: true,
        createdBy: actor.sub,
      },
    });

    // Link bill back to dispensation
    await tx.dispensation.update({
      where: { id: dispensation.id },
      data: { billId: bill.id },
    });

    // D. Create Payment Records
    let cashPaidPortion = 0;
    const paymentRecords: any[] = [];

    for (let pIdx = 0; pIdx < input.payments.length; pIdx++) {
      const pay = input.payments[pIdx];
      const paymentNo = paymentNos[pIdx];
      const cashPortion = pay.mode === 'cash' ? pay.amount : 0;
      cashPaidPortion += cashPortion;

      const pRec = await tx.payment.create({
        data: {
          hospitalId,
          paymentNo,
          paymentType: 'receipt',
          patientId: input.patientId ?? null,
          encounterId: input.encounterId ?? null,
          billId: bill.id,
          amount: new Prisma.Decimal(pay.amount),
          cashAmount: new Prisma.Decimal(cashPortion),
          splits: [{ mode: pay.mode, amount: pay.amount, referenceNo: pay.referenceNo ?? null }],
          counterId: activeLedger.counterId,
          ledgerId: activeLedger.id,
          status: 'done',
          createdBy: actor.sub,
        },
      });
      paymentRecords.push(pRec);
    }

    // E. Create stock_movements for each line (sale_out)
    for (const line of preview.lines) {
      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: line.itemId,
          locationId: input.storeId,
          batchNo: line.batchNo,
          expiryDate: line.expiryDate ? new Date(line.expiryDate) : null,
          qty: new Prisma.Decimal(-line.qty), // Negative for sale out
          rate: new Prisma.Decimal(line.mrp),
          mrp: new Prisma.Decimal(line.mrp),
          purchaseRate: new Prisma.Decimal(line.purchaseRate),
          schedule: line.schedule,
          movementType: 'sale_out',
          referenceType: 'bill',
          referenceId: bill.id,
          reason: `Sale: ${billNo}`.slice(0, 60),
          createdBy: actor.sub,
        },
      });
    }

    // F. Update Medication Orders status (if opd_rx)
    if (input.kind === 'opd_rx' && input.prescriptionNo) {
      const orders = await tx.medicationOrder.findMany({
        where: { hospitalId, prescriptionNo: input.prescriptionNo },
      });

      const dispensedLineMap = new Map<string, number>();
      preview.lines.forEach((l) => {
        if (l.orderId) {
          dispensedLineMap.set(l.orderId, (dispensedLineMap.get(l.orderId) ?? 0) + l.qty);
        }
      });

      for (const ord of orders) {
        const qtyPrescribed = Number(ord.quantity ?? 1);
        const qtyDispensedNow = dispensedLineMap.get(ord.id) ?? 0;
        if (qtyDispensedNow >= qtyPrescribed) {
          await tx.medicationOrder.update({
            where: { id: ord.id },
            data: { pharmacyStatus: 'dispensed' },
          });
        } else if (qtyDispensedNow > 0) {
          await tx.medicationOrder.update({
            where: { id: ord.id },
            data: { pharmacyStatus: 'partially_dispensed' },
          });
        }
      }
    }

    // G. Redeem Coupon if applied
    if (input.couponCode) {
      const coupon = await tx.coupon.findFirst({
        where: { hospitalId, code: input.couponCode },
      });
      if (coupon) {
        await redeemCoupon(
          hospitalId,
          coupon.id,
          {
            billId: bill.id,
            patientId: input.patientId,
            discountApplied: preview.totals.couponDiscount,
          },
          actor.sub
        );
      }
    }

    // H. Audit log
    await audit({
      userId: actor.sub,
      hospitalId,
      action: 'pharmacy.sale.completed',
      module: 'pharmacy',
      entityId: bill.id,
      newValues: {
        billNo,
        dispenseNo,
        kind: input.kind,
        net: preview.totals.net,
        totalPaid,
        linesCount: preview.lines.length,
      },
    });

    return {
      bill,
      dispensation,
      payments: paymentRecords,
    };
  }, { maxWait: 20000, timeout: 30000 });

  // Automatically release prescription lock upon successful sale completion
  if (input.prescriptionNo) {
    try {
      releasePrescriptionLock(hospitalId, input.prescriptionNo, actor.sub);
    } catch {
      // Ignore if lock was not held or already cleared
    }
  }

  return txResult;
}

/**
 * Generates statutory printable receipt (A4 or thermal 80mm).
 */
export async function generateBillPdf(
  hospitalId: string,
  billId: string,
  format: 'a4' | 'thermal' = 'a4'
): Promise<Buffer> {
  const bill = await prisma.bill.findFirstOrThrow({
    where: { id: billId, hospitalId },
    include: {
      hospital: true,
      patient: true,
      dispensation: true,
      counter: true,
    },
  });

  const dispensation = bill.dispensation;
  const lines = (dispensation?.lines as any[]) ?? [];
  const totals = (bill.totals as any) || {};
  const customer = (bill.customer as any) || {};
  const outsidePrescriber = (bill.outsidePrescriber as any) || {};

  return new Promise((resolve, reject) => {
    const isThermal = format === 'thermal';
    const doc = new PDFDocument({
      size: isThermal ? [226, 800] : 'A4', // 80mm width = ~226pt
      margin: isThermal ? 10 : 36,
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    // Header
    doc.fontSize(isThermal ? 12 : 16).text(bill.hospital.name, { align: 'center' });
    const addr = [bill.hospital.addressLine1, bill.hospital.city, bill.hospital.state].filter(Boolean).join(', ');
    doc.fontSize(isThermal ? 8 : 10).text(addr, { align: 'center' });
    if (bill.hospital.gstin) {
      doc.text(`GSTIN: ${bill.hospital.gstin}`, { align: 'center' });
    }
    doc.moveDown(0.5);

    doc.fontSize(isThermal ? 10 : 12).text('PHARMACY TAX INVOICE', { align: 'center', underline: true });
    doc.moveDown(0.5);

    // Bill metadata
    doc.fontSize(isThermal ? 8 : 9);
    doc.text(`Invoice No: ${bill.billNo} | Date: ${bill.createdAt.toISOString().slice(0, 10)}`);
    if (dispensation?.dispenseNo) {
      doc.text(`Dispensation No: ${dispensation.dispenseNo}`);
    }

    // Patient / Customer
    const patientName = bill.patient?.fullName ?? customer.name ?? 'Walk-in Customer';
    const patientMobile = bill.patient?.mobile ?? customer.mobile ?? 'N/A';
    doc.text(`Customer/Patient: ${patientName} | Mobile: ${patientMobile}`);
    if (bill.patient?.patientNo) {
      doc.text(`UHID: ${bill.patient.patientNo}`);
    }

    // Prescriber
    if (outsidePrescriber.name) {
      doc.text(`Prescriber: Dr. ${outsidePrescriber.name} (${outsidePrescriber.clinic ?? 'Clinic'})`);
    }

    doc.moveDown(0.5);
    doc.text('------------------------------------------------------------');

    // Table Header
    if (isThermal) {
      doc.text('Item | Batch | Exp | Qty | Rate | Total');
    } else {
      doc.text('Item Name / Brand | HSN | Batch | Expiry | Qty | MRP | Disc% | Taxable | GST | Total');
    }
    doc.text('------------------------------------------------------------');

    // Items
    let hasScheduleH = false;
    for (const l of lines) {
      if (l.schedule === 'H' || l.schedule === 'H1') hasScheduleH = true;
      if (isThermal) {
        doc.text(`${l.brand || l.itemName}`);
        doc.text(`  ${l.batchNo} | ${l.expiryDate?.slice(0, 7) ?? 'N/A'} | x${l.qty} | ₹${l.mrp} | ₹${l.lineTotal}`);
      } else {
        doc.text(
          `${l.brand || l.itemName} | ${l.hsn ?? '3004'} | ${l.batchNo} | ${l.expiryDate?.slice(0, 7) ?? 'N/A'} | ${l.qty} | ₹${l.mrp} | ${l.discountPercent}% | ₹${l.taxable} | ₹${(l.cgstAmount + l.sgstAmount).toFixed(2)} | ₹${l.lineTotal}`
        );
      }
    }
    doc.text('------------------------------------------------------------');

    // Totals
    doc.text(`Subtotal: ₹${totals.subtotal ?? 0}`, { align: 'right' });
    if (totals.discount > 0) {
      doc.text(`Discount: -₹${totals.discount}`, { align: 'right' });
    }
    if (totals.couponDiscount > 0) {
      doc.text(`Coupon Discount: -₹${totals.couponDiscount}`, { align: 'right' });
    }
    doc.text(`Taxable Amount: ₹${totals.taxable ?? 0}`, { align: 'right' });
    doc.text(`CGST: ₹${totals.cgst ?? 0} | SGST: ₹${totals.sgst ?? 0}`, { align: 'right' });
    if (totals.roundOff) {
      doc.text(`Round Off: ₹${totals.roundOff}`, { align: 'right' });
    }
    doc.fontSize(isThermal ? 9 : 11).text(`NET AMOUNT PAID: ₹${totals.net ?? 0}`, { align: 'right' });
    doc.moveDown();

    // Statutory schedule warning
    if (hasScheduleH) {
      doc.fontSize(isThermal ? 7 : 8).text(
        'SCHEDULE H/H1 DRUG WARNING: To be sold by retail on the prescription of a Registered Medical Practitioner only.',
        { oblique: true }
      );
      doc.moveDown(0.5);
    }

    doc.fontSize(isThermal ? 7 : 8).text('Thank you. Medicines once sold cannot be returned without original cash receipt.', { align: 'center' });

    doc.end();
  });
}

/**
 * Cancels a pharmacy bill during the active shift, reversing inventory and posting refund (PART T4 Module 4).
 */
export async function cancelBill(
  hospitalId: string,
  billId: string,
  input: CancelBillInput,
  actor: { sub: string; role: string; name?: string }
) {
  const bill = await prisma.bill.findFirstOrThrow({
    where: { id: billId, hospitalId },
    include: {
      dispensation: true,
      payments: true,
    },
  });

  if (bill.status === 'cancelled') {
    throw Object.assign(new Error('Bill is already cancelled.'), {
      status: 400,
      code: 'ALREADY_CANCELLED',
    });
  }

  // Ensure same day cancellation unless supervisor override is provided
  const billDate = new Date(bill.createdAt).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  if (billDate !== today) {
    const isSupervisor = ['admin', 'super_admin', 'incharge', 'pharmacist_incharge'].includes(actor.role);
    if (!isSupervisor && !input.supervisorOverrideToken) {
      throw Object.assign(
        new Error('Bills can only be cancelled on the same day during the active shift. Past-date cancellation requires supervisor override.'),
        { status: 400, code: 'CANCELLATION_WINDOW_EXPIRED' }
      );
    }
  }

  const totals = (bill.totals as any) || {};
  const refundAmount = Number(totals.paid ?? totals.net ?? 0);

  return prisma.$transaction(async (tx) => {
    // 1. Mark bill cancelled
    const currentVerification = (bill.verification as Record<string, any>) || {};
    const updatedBill = await tx.bill.update({
      where: { id: bill.id },
      data: {
        status: 'cancelled',
        verification: {
          ...currentVerification,
          cancelReason: input.reason,
          cancelledBy: actor.sub,
          cancelledAt: new Date().toISOString(),
        },
      },
    });

    // 2. Mark dispensation cancelled
    if (bill.dispensationId) {
      await tx.dispensation.update({
        where: { id: bill.dispensationId },
        data: {
          status: 'cancelled',
          cancelReason: input.reason,
        },
      });
    }

    // 3. Compensatory stock movements: reverse sale_out with adjustment_in back to store
    const lines = (bill.dispensation?.lines as any[]) ?? [];
    for (const l of lines) {
      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: l.itemId,
          locationId: bill.dispensation!.storeId,
          batchNo: l.batchNo,
          expiryDate: l.expiryDate ? new Date(l.expiryDate) : null,
          qty: new Prisma.Decimal(l.qty), // Positive: return to stock
          rate: new Prisma.Decimal(l.mrp),
          mrp: new Prisma.Decimal(l.mrp),
          purchaseRate: new Prisma.Decimal(l.purchaseRate ?? 0),
          schedule: l.schedule,
          movementType: 'adjustment_in',
          referenceType: 'bill_cancellation',
          referenceId: bill.id,
          reason: `Bill cancelled: ${bill.billNo}`.slice(0, 60),
          createdBy: actor.sub,
        },
      });
    }

    // 4. Create refund payment record
    const refundNo = await getNextSequenceNumber(hospitalId, 'refund');
    await tx.payment.create({
      data: {
        hospitalId,
        paymentNo: refundNo,
        paymentType: 'refund',
        billId: bill.id,
        patientId: bill.patientId,
        encounterId: bill.encounterId,
        amount: new Prisma.Decimal(refundAmount),
        cashAmount: new Prisma.Decimal(refundAmount),
        splits: [{ mode: 'cash', amount: refundAmount }],
        counterId: bill.counterId,
        ledgerId: bill.ledgerId,
        remarks: `Refund on Bill Cancellation: ${input.reason}`,
        status: 'done',
        createdBy: actor.sub,
      },
    });

    // 5. Revert medication order status to 'pending' if linked
    if (bill.dispensation?.prescriptionNo) {
      await tx.medicationOrder.updateMany({
        where: { hospitalId, prescriptionNo: bill.dispensation.prescriptionNo },
        data: { pharmacyStatus: 'pending' },
      });
    }

    // 6. Audit log
    await audit({
      userId: actor.sub,
      hospitalId,
      action: 'pharmacy.bill.cancelled',
      module: 'pharmacy',
      entityId: bill.id,
      newValues: {
        billNo: bill.billNo,
        refundAmount,
        reason: input.reason,
      },
    });

    return updatedBill;
  });
}

/**
 * Retrieves details of a specific pharmacy bill.
 */
export async function getBill(hospitalId: string, billId: string) {
  const bill = await prisma.bill.findFirst({
    where: { id: billId, hospitalId },
    include: {
      dispensation: true,
      payments: true,
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          mobile: true,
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

  if (!bill) {
    throw Object.assign(new Error(`Pharmacy bill "${billId}" not found`), {
      status: 404,
      code: 'BILL_NOT_FOUND',
    });
  }

  return bill;
}

/**
 * Lists pharmacy counter bills with filtering and pagination.
 */
export async function listBills(hospitalId: string, query: ListBillsQueryInput) {
  const where: any = {
    hospitalId,
    billType: { in: ['pharmacy_rx', 'pharmacy_walkin', 'otc', 'pharmacy_staff'] },
  };

  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }

  if (query.kind && query.kind !== 'all') {
    if (query.kind === 'opd_rx') where.billType = 'pharmacy_rx';
    else if (query.kind === 'walkin') where.billType = 'pharmacy_walkin';
    else if (query.kind === 'otc') where.billType = 'otc';
    else if (query.kind === 'staff') where.billType = 'pharmacy_staff';
  }

  if (query.storeId) {
    where.dispensation = { storeId: query.storeId };
  }

  if (query.counterId) {
    where.counterId = query.counterId;
  }

  if (query.date) {
    const start = new Date(`${query.date}T00:00:00.000Z`);
    const end = new Date(`${query.date}T23:59:59.999Z`);
    where.createdAt = { gte: start, lte: end };
  } else if (query.startDate || query.endDate) {
    where.createdAt = {};
    if (query.startDate) where.createdAt.gte = new Date(`${query.startDate}T00:00:00.000Z`);
    if (query.endDate) where.createdAt.lte = new Date(`${query.endDate}T23:59:59.999Z`);
  }

  if (query.search) {
    where.OR = [
      { billNo: { contains: query.search, mode: 'insensitive' } },
      { patient: { fullName: { contains: query.search, mode: 'insensitive' } } },
      { patient: { patientNo: { contains: query.search, mode: 'insensitive' } } },
      { patient: { mobile: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const page = query.page ?? 1;
  const limit = query.limit ?? 50;
  const skip = (page - 1) * limit;

  const [total, bills] = await Promise.all([
    prisma.bill.count({ where }),
    prisma.bill.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        dispensation: true,
        payments: true,
        patient: {
          select: {
            id: true,
            patientNo: true,
            fullName: true,
            mobile: true,
          },
        },
      },
    }),
  ]);

  return {
    bills,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}
