import { prisma } from '../../../../db/prisma';
import { DecimalHelper } from '../common/decimalHelper';
import { getNextSequenceNumber } from '../../common/numbering';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import {
  CreatePaymentOutSchema,
  ListPaymentsOutQuerySchema,
  ApprovePaymentOutSchema,
  ExecutePaymentOutSchema,
  ListPayablesQuerySchema,
  SalaryBatchImportSchema,
} from './paymentsOut.schemas';

export interface ActorContext {
  sub: string;
  role: string;
  subRole?: string;
  branchId?: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. PAYABLES VIEW & SUPPLIER CREDIT NOTES
// ─────────────────────────────────────────────────────────────────────────────

export async function listPayables(hospitalId: string, query: z.infer<typeof ListPayablesQuerySchema>) {
  let whereClause = `WHERE hospital_id = '${hospitalId}'::uuid`;

  if (query.payableType) {
    whereClause += ` AND payable_type = '${query.payableType}'`;
  }
  if (query.partyId) {
    whereClause += ` AND party_id = '${query.partyId}'::uuid`;
  }
  if (query.search) {
    const safeSearch = query.search.replace(/'/g, "''");
    whereClause += ` AND (payee_name ILIKE '%${safeSearch}%' OR doc_reference ILIKE '%${safeSearch}%' OR invoice_no ILIKE '%${safeSearch}%')`;
  }

  const offset = (query.page - 1) * query.limit;

  const countQuery = `SELECT COUNT(*)::int as total FROM payables_view ${whereClause}`;
  const dataQuery = `
    SELECT 
      hospital_id,
      ref_id,
      payable_type,
      party_id,
      payee_name,
      doc_reference,
      invoice_no,
      gross_amount::float as gross_amount,
      paid_amount::float as paid_amount,
      balance_due::float as balance_due,
      due_date::text as due_date,
      bill_date::text as bill_date
    FROM payables_view
    ${whereClause}
    ORDER BY due_date ASC
    LIMIT ${query.limit} OFFSET ${offset}
  `;

  const [countRes, items] = await Promise.all([
    prisma.$queryRawUnsafe<{ total: number }[]>(countQuery),
    prisma.$queryRawUnsafe<any[]>(dataQuery),
  ]);

  const total = countRes[0]?.total || 0;

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    },
  };
}

export async function getSupplierPayablesWithCreditNotes(hospitalId: string, supplierPartyId: string) {
  const supplier = await prisma.party.findFirst({
    where: { id: supplierPartyId, hospitalId, partyType: 'supplier' },
  });
  if (!supplier) {
    throw Object.assign(new Error('Supplier party not found'), { status: 404, code: 'NOT_FOUND' });
  }

  // 1. Fetch pending GRNs
  const grns = await prisma.stockDocument.findMany({
    where: {
      hospitalId,
      partyId: supplierPartyId,
      docType: 'grn',
      status: { not: 'cancelled' },
    },
    orderBy: { createdAt: 'asc' },
  });

  const pendingGrns = grns.filter((grn) => {
    const inv = (grn.supplierInvoice as any) || {};
    const pStatus = inv.payment_status || 'unpaid';
    return ['unpaid', 'partly'].includes(pStatus);
  });

  // 2. Fetch available supplier returns (credit notes)
  const returns = await prisma.stockDocument.findMany({
    where: {
      hospitalId,
      partyId: supplierPartyId,
      docType: 'return_to_supplier',
      status: { not: 'cancelled' },
    },
    orderBy: { createdAt: 'asc' },
  });

  const availableCredits = returns
    .map((ret) => {
      const totals = (ret.totals as any) || {};
      const grossCredit = Number(totals.net ?? totals.gross ?? 0);
      const attrs = (ret.supplierInvoice as any) || {};
      const adjusted = Number(attrs.adjusted_amount ?? 0);
      const available = Math.max(0, DecimalHelper.toNumber(DecimalHelper.sub(grossCredit, adjusted)));
      return {
        id: ret.id,
        docNo: ret.docNo,
        date: ret.createdAt,
        totalCredit: grossCredit,
        adjustedAmount: adjusted,
        availableCredit: available,
      };
    })
    .filter((c) => c.availableCredit > 0);

  const totalPayable = pendingGrns.reduce((sum, grn) => {
    const inv = (grn.supplierInvoice as any) || {};
    const totals = (grn.totals as any) || {};
    const net = Number(totals.net ?? totals.gross ?? 0);
    const paid = Number(inv.paid_amount ?? 0);
    return DecimalHelper.toNumber(DecimalHelper.add(sum, Math.max(0, net - paid)));
  }, 0);

  const totalAvailableCredit = availableCredits.reduce(
    (sum, c) => DecimalHelper.toNumber(DecimalHelper.add(sum, c.availableCredit)),
    0
  );

  return {
    supplier: {
      id: supplier.id,
      name: supplier.name,
      code: supplier.code,
      gstin: supplier.gstin,
    },
    summary: {
      totalPayable: DecimalHelper.toNumber(DecimalHelper.round(totalPayable)),
      totalAvailableCredit: DecimalHelper.toNumber(DecimalHelper.round(totalAvailableCredit)),
      netPayable: DecimalHelper.toNumber(DecimalHelper.round(Math.max(0, totalPayable - totalAvailableCredit))),
    },
    pendingGrns: pendingGrns.map((g) => {
      const inv = (g.supplierInvoice as any) || {};
      const totals = (g.totals as any) || {};
      const net = Number(totals.net ?? totals.gross ?? 0);
      const paid = Number(inv.paid_amount ?? 0);
      return {
        id: g.id,
        docNo: g.docNo,
        invoiceNo: inv.invoice_no,
        invoiceDate: inv.invoice_date || g.createdAt,
        dueDate: inv.due_date,
        grossAmount: net,
        paidAmount: paid,
        balanceDue: Math.max(0, net - paid),
      };
    }),
    availableCredits,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. CREATE & APPROVE DISBURSEMENTS (payments_out)
// ─────────────────────────────────────────────────────────────────────────────

export async function createPaymentOut(
  hospitalId: string,
  input: z.infer<typeof CreatePaymentOutSchema>,
  actor: ActorContext
) {
  // Sec 40A(3) cash restriction: payments above ₹10,000 cannot be in cash
  if (input.mode === 'cash' && input.net > 10000) {
    throw Object.assign(
      new Error(`Income Tax Act Section 40A(3) violation: Cash payment of ₹${input.net} exceeds the ₹10,000 threshold. Use bank transfer or cheque.`),
      { status: 400, code: 'SEC_40A3_CASH_LIMIT_EXCEEDED' }
    );
  }

  const voucherNo = await getNextSequenceNumber(hospitalId, 'payment_out');

  // Approval limit logic:
  // cashier: 10,000 | billing_executive: 25,000 | finance_manager: 100,000
  const subRoleLimits: Record<string, number> = {
    cashier: 10000,
    billing_executive: 25000,
    finance_manager: 100000,
  };
  const userLimit = subRoleLimits[actor.subRole || 'finance_manager'] ?? 100000;
  const requiresApproval = input.net > userLimit;

  let initialStatus: string = requiresApproval ? 'pending_approval' : 'approved';
  let approvalId: string | null = null;

  if (requiresApproval) {
    const approvalNo = await getNextSequenceNumber(hospitalId, 'approval');
    const approval = await prisma.approval.create({
      data: {
        hospitalId,
        branchId: actor.branchId || null,
        approvalNo,
        approvalType: 'payment_out',
        sourceType: 'payment_out',
        requestedBy: actor.sub,
        requestedRole: actor.subRole || actor.role,
        amount: DecimalHelper.toDecimal(input.net),
        reason: input.notes || `Disbursement of ₹${input.net} for ${input.payeeType} exceeds approval limit of ₹${userLimit}`,
        status: 'pending',
        payload: {
          voucherNo,
          payeeType: input.payeeType,
          payeePartyId: input.payeePartyId,
          payeeUserId: input.payeeUserId,
          gross: input.gross,
          tdsAmount: input.tdsAmount,
          net: input.net,
          mode: input.mode,
        },
      },
    });
    approvalId = approval.id;
  }

  const paymentOut = await prisma.paymentOut.create({
    data: {
      hospitalId,
      voucherNo,
      payeeType: input.payeeType,
      payeePartyId: input.payeePartyId || null,
      payeeUserId: input.payeeUserId || null,
      periodFrom: input.periodFrom ? new Date(input.periodFrom) : null,
      periodTo: input.periodTo ? new Date(input.periodTo) : null,
      statement: (input.statement as any) || {},
      gross: DecimalHelper.toDecimal(input.gross),
      tdsSection: input.tdsSection || null,
      tdsAmount: DecimalHelper.toDecimal(input.tdsAmount),
      net: DecimalHelper.toDecimal(input.net),
      mode: input.mode,
      bankAccountCode: input.bankAccountCode || null,
      reference: input.reference || null,
      status: initialStatus,
      approvalId,
      createdBy: actor.sub,
    },
  });

  return paymentOut;
}

export async function approvePaymentOut(
  hospitalId: string,
  id: string,
  input: z.infer<typeof ApprovePaymentOutSchema>,
  actor: ActorContext
) {
  const paymentOut = await prisma.paymentOut.findFirst({
    where: { id, hospitalId },
  });
  if (!paymentOut) {
    throw Object.assign(new Error('Disbursement voucher not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (paymentOut.status !== 'pending_approval') {
    throw Object.assign(
      new Error(`Voucher is not in 'pending_approval' state (current: ${paymentOut.status})`),
      { status: 400, code: 'INVALID_STATUS' }
    );
  }

  // Separation of duties: creator cannot approve own payment
  if (paymentOut.createdBy === actor.sub) {
    throw Object.assign(
      new Error('Separation of duties constraint: Creator cannot approve their own disbursement request'),
      { status: 403, code: 'CANNOT_APPROVE_OWN_PAYMENT' }
    );
  }

  const newStatus = input.decision === 'approved' ? 'approved' : 'cancelled';

  if (paymentOut.approvalId) {
    await prisma.approval.update({
      where: { id: paymentOut.approvalId },
      data: {
        status: input.decision === 'approved' ? 'approved' : 'rejected',
        decider: { connect: { id: actor.sub } },
        decidedRole: actor.subRole || actor.role,
        decidedAt: new Date(),
        decisionComment: input.remarks || null,
      },
    });
  }

  const updated = await prisma.paymentOut.update({
    where: { id },
    data: {
      status: newStatus,
    },
  });

  return updated;
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. EXECUTE DISBURSEMENT (Bank UTR / Cheque / Cash Payout)
// ─────────────────────────────────────────────────────────────────────────────

export async function executePaymentOut(
  hospitalId: string,
  id: string,
  input: z.infer<typeof ExecutePaymentOutSchema>,
  actor: ActorContext
) {
  const paymentOut = await prisma.paymentOut.findFirst({
    where: { id, hospitalId },
  });
  if (!paymentOut) {
    throw Object.assign(new Error('Disbursement voucher not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (paymentOut.status !== 'approved') {
    throw Object.assign(
      new Error(`Disbursement cannot be paid: status must be 'approved' (current: ${paymentOut.status})`),
      { status: 400, code: 'NOT_APPROVED' }
    );
  }

  const netAmount = Number(paymentOut.net);
  let cashLedgerEntryId: string | null = null;

  // 1. If Cash mode, disburse from today's open Main Cash Ledger
  if (input.mode === 'cash') {
    const todayStr = input.paidOn;
    const mainLedger = await prisma.cashLedger.findFirst({
      where: {
        hospitalId,
        ledgerType: 'main',
        businessDate: new Date(todayStr),
        status: 'open',
      },
    });

    if (!mainLedger) {
      throw Object.assign(
        new Error(`No open Main Cash Ledger found for business date ${todayStr}. Open the main ledger first.`),
        { status: 409, code: 'NO_OPEN_MAIN_LEDGER' }
      );
    }

    const cashEntry = await prisma.cashLedgerEntry.create({
      data: {
        hospitalId,
        ledgerId: mainLedger.id,
        entryType: 'petty_cash',
        direction: 'out',
        amount: DecimalHelper.toDecimal(netAmount),
        voucherNo: paymentOut.voucherNo,
        reason: `Disbursement: ${paymentOut.payeeType} payment via voucher ${paymentOut.voucherNo}`,
        createdBy: actor.sub,
      },
    });
    cashLedgerEntryId = cashEntry.id;
  }

  // 2. If Bank Transfer / Cheque, record in bank_items table
  if (['bank_transfer', 'cheque', 'upi'].includes(input.mode)) {
    const bankAccountCode = input.bankAccountCode || paymentOut.bankAccountCode || 'HDFC-MAIN';
    await prisma.bankItem.create({
      data: {
        hospitalId,
        bankAccountCode,
        itemType: input.mode === 'cheque' ? 'cheque_issued' : 'statement_line',
        txnDate: new Date(input.paidOn),
        valueDate: new Date(input.paidOn),
        amount: DecimalHelper.toDecimal(-netAmount), // Negative for debit out
        reference: input.reference,
        description: `Disbursement ${paymentOut.voucherNo} to ${paymentOut.payeeType}`,
        status: input.mode === 'cheque' ? 'expected' : 'cleared',
        links: [{ type: 'payment_out', id: paymentOut.id, voucherNo: paymentOut.voucherNo }],
        createdBy: actor.sub,
      },
    });
  }

  // 3. If Supplier payment, update the GRN stock documents
  if (paymentOut.payeeType === 'supplier') {
    const stmt = (paymentOut.statement as any) || {};
    const invLines: any[] = stmt.invoices || [];

    for (const line of invLines) {
      if (line.stockDocumentId) {
        const grn = await prisma.stockDocument.findUnique({ where: { id: line.stockDocumentId } });
        if (grn) {
          const inv = (grn.supplierInvoice as any) || {};
          const currentPaid = Number(inv.paid_amount ?? 0);
          const thisPaid = Number(line.paidAmount ?? line.payableAmount ?? line.amount ?? 0);
          const totalPaid = DecimalHelper.toNumber(DecimalHelper.add(currentPaid, thisPaid));
          const creditAdj = Number(line.creditAdjusted ?? 0);
          const totalSettled = DecimalHelper.toNumber(DecimalHelper.add(totalPaid, creditAdj));
          const gross = Number((grn.totals as any)?.net ?? (grn.totals as any)?.gross ?? 0);
          const pStatus = totalSettled >= gross ? 'paid' : 'partly';

          await prisma.stockDocument.update({
            where: { id: line.stockDocumentId },
            data: {
              supplierInvoice: {
                ...inv,
                paid_amount: totalPaid,
                payment_status: pStatus,
                paid_on: input.paidOn,
                utr: input.reference,
              },
            },
          });
        }
      }
    }
  }

  // 4. Update payments_out record to 'paid'
  const updated = await prisma.paymentOut.update({
    where: { id },
    data: {
      status: 'paid',
      mode: input.mode,
      bankAccountCode: input.bankAccountCode || paymentOut.bankAccountCode,
      reference: input.reference,
      paidOn: new Date(input.paidOn),
      cashLedgerEntryId,
    },
  });

  return updated;
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. SALARY BATCH IMPORT & DOCTOR PAYOUTS
// ─────────────────────────────────────────────────────────────────────────────

export async function importSalaryBatch(
  hospitalId: string,
  input: z.infer<typeof SalaryBatchImportSchema>,
  actor: ActorContext
) {
  const voucherNo = await getNextSequenceNumber(hospitalId, 'payment_out');

  let totalGross = 0;
  let totalDeductions = 0;
  let totalTds = 0;
  let totalNet = 0;

  for (const emp of input.employees) {
    totalGross = DecimalHelper.toNumber(DecimalHelper.add(totalGross, emp.grossSalary));
    totalDeductions = DecimalHelper.toNumber(DecimalHelper.add(totalDeductions, emp.deductions));
    totalTds = DecimalHelper.toNumber(DecimalHelper.add(totalTds, emp.tds));
    totalNet = DecimalHelper.toNumber(DecimalHelper.add(totalNet, emp.netSalary));
  }

  const paymentOut = await prisma.paymentOut.create({
    data: {
      hospitalId,
      voucherNo,
      payeeType: 'salary_batch',
      periodFrom: new Date(input.periodFrom),
      periodTo: new Date(input.periodTo),
      statement: {
        batchSize: input.employees.length,
        employees: input.employees,
        summary: {
          totalGross,
          totalDeductions,
          totalTds,
          totalNet,
        },
      },
      gross: DecimalHelper.toDecimal(totalGross),
      tdsSection: '192',
      tdsAmount: DecimalHelper.toDecimal(totalTds),
      net: DecimalHelper.toDecimal(totalNet),
      mode: 'bank_transfer',
      bankAccountCode: input.bankAccountCode,
      status: 'approved', // Pre-calculated payroll batch
      createdBy: actor.sub,
    },
  });

  return paymentOut;
}

export async function listPaymentsOut(
  hospitalId: string,
  query: z.infer<typeof ListPaymentsOutQuerySchema>
) {
  const where: any = { hospitalId };

  if (query.payeeType) where.payeeType = query.payeeType;
  if (query.status) where.status = query.status;
  if (query.payeePartyId) where.payeePartyId = query.payeePartyId;
  if (query.payeeUserId) where.payeeUserId = query.payeeUserId;

  if (query.dateFrom || query.dateTo) {
    where.createdAt = {};
    if (query.dateFrom) where.createdAt.gte = new Date(query.dateFrom);
    if (query.dateTo) where.createdAt.lte = new Date(`${query.dateTo}T23:59:59.999Z`);
  }

  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    prisma.paymentOut.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        payeeParty: { select: { id: true, name: true, code: true, partyType: true } },
        payeeUser: { select: { id: true, name: true, email: true } },
      },
    }),
    prisma.paymentOut.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    },
  };
}

export async function getPaymentOutById(hospitalId: string, id: string) {
  const paymentOut = await prisma.paymentOut.findFirst({
    where: { id, hospitalId },
    include: {
      payeeParty: true,
      payeeUser: true,
      approval: true,
    },
  });

  if (!paymentOut) {
    throw Object.assign(new Error('Disbursement voucher not found'), { status: 404, code: 'NOT_FOUND' });
  }

  return paymentOut;
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. PAYMENT VOUCHER PDF GENERATION (pdfkit)
// ─────────────────────────────────────────────────────────────────────────────

export async function generatePaymentVoucherPdf(hospitalId: string, id: string): Promise<Buffer> {
  const voucher = await getPaymentOutById(hospitalId, id);
  const hospital = await prisma.hospital.findUnique({ where: { id: hospitalId } });

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    // Header
    doc.fontSize(18).font('Helvetica-Bold').text(hospital?.name || 'HOSPITAL MANAGEMENT SYSTEM', { align: 'center' });
    doc.fontSize(10).font('Helvetica').text(`${hospital?.addressLine1 || ''}, ${hospital?.city || ''}`, { align: 'center' });
    doc.text(`GSTIN: ${hospital?.gstin || 'N/A'} | PAN: ${hospital?.pan || 'N/A'}`, { align: 'center' });
    doc.moveDown(1);

    doc.rect(40, doc.y, 515, 24).fill('#2c3e50');
    doc.fillColor('#ffffff').fontSize(12).font('Helvetica-Bold').text('PAYMENT DISBURSEMENT VOUCHER', 40, doc.y + 6, {
      align: 'center',
      width: 515,
    });
    doc.moveDown(1.5);
    doc.fillColor('#000000');

    // Voucher Meta
    const metaY = doc.y;
    doc.fontSize(9).font('Helvetica-Bold').text('DISBURSEMENT TO:');
    doc.font('Helvetica').text(voucher.payeeParty?.name || voucher.payeeUser?.name || 'Beneficiary');
    doc.text(`Payee Category: ${voucher.payeeType.toUpperCase()}`);

    doc.font('Helvetica-Bold').text('VOUCHER DETAILS:', 340, metaY);
    doc.font('Helvetica').text(`Voucher No: ${voucher.voucherNo}`, 340);
    doc.text(`Payment Mode: ${voucher.mode ? voucher.mode.toUpperCase() : 'N/A'}`, 340);
    doc.text(`Reference / UTR: ${voucher.reference || 'Pending'}`, 340);
    doc.text(`Disbursement Date: ${voucher.paidOn ? voucher.paidOn.toISOString().slice(0, 10) : 'Pending Execution'}`, 340);
    doc.text(`Status: ${voucher.status.toUpperCase()}`, 340);

    doc.moveDown(2);

    // Financial Box
    const boxTop = doc.y;
    doc.rect(40, boxTop, 515, 80).fill('#f8f9fa');
    doc.fillColor('#000000').fontSize(10).font('Helvetica-Bold');
    doc.text('Gross Payable Amount:', 60, boxTop + 15);
    doc.text(`₹ ${Number(voucher.gross).toFixed(2)}`, 380, boxTop + 15, { align: 'right', width: 150 });

    if (Number(voucher.tdsAmount) > 0) {
      doc.text(`Less: TDS Deduction (Sec ${voucher.tdsSection || 'N/A'}):`, 60, boxTop + 35);
      doc.text(`- ₹ ${Number(voucher.tdsAmount).toFixed(2)}`, 380, boxTop + 35, { align: 'right', width: 150 });
    }

    doc.fillColor('#27ae60').fontSize(12).font('Helvetica-Bold');
    doc.text('Net Amount Disbursed:', 60, boxTop + 55);
    doc.text(`₹ ${Number(voucher.net).toFixed(2)}`, 380, boxTop + 55, { align: 'right', width: 150 });

    doc.moveDown(5);
    doc.fillColor('#000000').fontSize(9).font('Helvetica');

    // Signatures
    const signY = 680;
    doc.lineCap('butt').moveTo(60, signY).lineTo(180, signY).stroke();
    doc.text('Prepared By / Cashier', 60, signY + 5);

    doc.moveTo(220, signY).lineTo(340, signY).stroke();
    doc.text('Verified By / Finance', 220, signY + 5);

    doc.moveTo(380, signY).lineTo(500, signY).stroke();
    doc.text('Receiver / Authorized Signatory', 380, signY + 5);

    doc.end();
  });
}
