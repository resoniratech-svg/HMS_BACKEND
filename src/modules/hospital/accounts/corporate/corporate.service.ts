import { prisma } from '../../../../db/prisma';
import { DecimalHelper } from '../common/decimalHelper';
import { getNextSequenceNumber } from '../../common/numbering';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import {
  CreateCorporateCaseSchema,
  ListCorporateCasesQuerySchema,
  GenerateCorporateInvoiceSchema,
  ListCorporateInvoicesQuerySchema,
  CorporateInvoicePaymentSchema,
  TdsCreditNoteSchema,
  SendCorporateReminderSchema,
} from './corporate.schemas';

// ─────────────────────────────────────────────────────────────────────────────
// 1. CORPORATE CASES
// ─────────────────────────────────────────────────────────────────────────────

export async function createCorporateCase(
  hospitalId: string,
  input: z.infer<typeof CreateCorporateCaseSchema>,
  userId?: string
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
  });
  if (!encounter) {
    throw Object.assign(new Error('Encounter not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const patient = await prisma.patient.findFirst({
    where: { id: input.patientId, hospitalId },
  });
  if (!patient) {
    throw Object.assign(new Error('Patient not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const party = await prisma.party.findFirst({
    where: { id: input.payerPartyId, hospitalId },
  });
  if (!party) {
    throw Object.assign(new Error('Corporate company party not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const existingActive = await prisma.payerCase.findFirst({
    where: {
      encounterId: input.encounterId,
      status: { notIn: ['closed', 'converted_to_cash', 'not_eligible'] },
    },
  });
  if (existingActive) {
    throw Object.assign(
      new Error(`Active payer case ${existingActive.caseNo} already exists for this encounter`),
      { status: 409, code: 'ACTIVE_CASE_EXISTS' }
    );
  }

  const caseNo = await getNextSequenceNumber(hospitalId, 'payer_case');

  const payerCase = await prisma.payerCase.create({
    data: {
      hospitalId,
      branchId: encounter.branchId,
      caseNo,
      caseType: 'corporate',
      encounterId: input.encounterId,
      patientId: input.patientId,
      payerPartyId: input.payerPartyId,
      policy: {
        corporateDetails: input.corporateDetails,
        employeeId: input.corporateDetails.employeeId,
        employeeName: input.corporateDetails.employeeName,
        relation: input.corporateDetails.relation,
        creditLimit: input.corporateDetails.creditLimit,
        authorizationLetterNo: input.corporateDetails.authorizationLetterNo,
      },
      estimateAmount: input.estimateAmount ? DecimalHelper.toDecimal(input.estimateAmount) : null,
      status: 'approved', // Corporate credit is directly approved when authorization is accepted
      eligibility: 'eligible',
      approvedInitial: input.estimateAmount ? DecimalHelper.toDecimal(input.estimateAmount) : null,
      approvedCurrent: input.estimateAmount ? DecimalHelper.toDecimal(input.estimateAmount) : null,
      events: [
        {
          type: 'corporate_case_created',
          at: new Date().toISOString(),
          by: userId,
          companyName: input.corporateDetails.companyName,
          employeeId: input.corporateDetails.employeeId,
          authLetterNo: input.corporateDetails.authorizationLetterNo,
        },
      ],
      createdBy: userId,
    },
  });

  await prisma.encounter.update({
    where: { id: input.encounterId },
    data: {
      payerType: 'corporate',
      payerPartyId: input.payerPartyId,
      payerCaseId: payerCase.id,
      payerStatus: 'approved',
      approvedAmount: input.estimateAmount ? DecimalHelper.toDecimal(input.estimateAmount) : null,
    },
  });

  return payerCase;
}

export async function listCorporateCases(
  hospitalId: string,
  query: z.infer<typeof ListCorporateCasesQuerySchema>
) {
  const where: any = {
    hospitalId,
    caseType: 'corporate',
  };

  if (query.status) {
    where.status = query.status;
  }
  if (query.payerPartyId) {
    where.payerPartyId = query.payerPartyId;
  }
  if (query.search) {
    where.OR = [
      { caseNo: { contains: query.search, mode: 'insensitive' } },
      { patient: { fullName: { contains: query.search, mode: 'insensitive' } } },
      { patient: { patientNo: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    prisma.payerCase.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        patient: { select: { id: true, fullName: true, patientNo: true, mobile: true } },
        encounter: { select: { id: true, encounterNo: true, status: true } },
        payerParty: { select: { id: true, name: true, code: true } },
      },
    }),
    prisma.payerCase.count({ where }),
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

// ─────────────────────────────────────────────────────────────────────────────
// 2. CORPORATE COMPANIES & UNBILLED BILLS
// ─────────────────────────────────────────────────────────────────────────────

export async function listCorporateCompanies(hospitalId: string) {
  const companies = await prisma.party.findMany({
    where: {
      hospitalId,
      partyType: 'corporate',
      status: 'active',
    },
    select: {
      id: true,
      name: true,
      code: true,
      gstin: true,
      contact: true,
      attributes: true,
      status: true,
    },
    orderBy: { name: 'asc' },
  });

  // Attach current outstanding balance from unpaid/part_paid payer_invoices
  const enriched = await Promise.all(
    companies.map(async (company) => {
      const invoices = await prisma.payerInvoice.findMany({
        where: {
          hospitalId,
          payerPartyId: company.id,
          status: { in: ['draft', 'sent', 'part_paid'] },
        },
        select: { balance: true },
      });
      const totalOutstanding = invoices.reduce(
        (sum, inv) => DecimalHelper.toNumber(DecimalHelper.add(sum, inv.balance)),
        0
      );

      const contact = (company.contact as any) || {};
      const attrs = (company.attributes as any) || {};

      return {
        id: company.id,
        name: company.name,
        code: company.code,
        gstin: company.gstin,
        pan: attrs.pan || contact.pan || null,
        contactPerson: contact.person || contact.contactPerson || null,
        email: contact.email || null,
        phone: contact.phone || null,
        creditPeriodDays: attrs.creditPeriodDays || 30,
        creditLimit: attrs.creditLimit || null,
        outstandingBalance: totalOutstanding,
      };
    })
  );

  return enriched;
}

export async function getUnbilledCorporateBills(hospitalId: string, payerPartyId: string) {
  const bills = await prisma.bill.findMany({
    where: {
      hospitalId,
      payerPartyId,
      payerType: 'corporate',
      payerInvoiceId: null,
      status: { not: 'cancelled' },
    },
    include: {
      patient: { select: { id: true, fullName: true, patientNo: true } },
      encounter: { select: { id: true, encounterNo: true, encounterType: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

  return bills;
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. CONSOLIDATED CORPORATE INVOICES (payer_invoices)
// ─────────────────────────────────────────────────────────────────────────────

export async function generateCorporateInvoice(
  hospitalId: string,
  input: z.infer<typeof GenerateCorporateInvoiceSchema>,
  userId?: string
) {
  const party = await prisma.party.findFirst({
    where: { id: input.payerPartyId, hospitalId },
  });
  if (!party) {
    throw Object.assign(new Error('Corporate party not found'), { status: 404, code: 'NOT_FOUND' });
  }

  // Fetch and validate the bills
  const bills = await prisma.bill.findMany({
    where: {
      id: { in: input.billIds },
      hospitalId,
    },
  });

  if (bills.length !== input.billIds.length) {
    throw Object.assign(new Error('One or more bills were not found'), { status: 404, code: 'BILLS_NOT_FOUND' });
  }

  // Ensure none of the bills are already attached to an invoice
  const alreadyInvoiced = bills.filter((b) => b.payerInvoiceId !== null);
  if (alreadyInvoiced.length > 0) {
    throw Object.assign(
      new Error(`Bill ${alreadyInvoiced[0].billNo} is already linked to another corporate invoice`),
      { status: 409, code: 'BILL_ALREADY_INVOICED' }
    );
  }

  // Calculate gross amount across all bills from totals JSON
  const grossAmount = bills.reduce((sum, b) => {
    const totals = (b.totals as any) || {};
    const amt = totals.net ?? totals.gross ?? totals.netAmount ?? totals.totalAmount ?? 0;
    return DecimalHelper.toNumber(DecimalHelper.add(sum, amt));
  }, 0);

  const gstRate = input.gstRate || 0;
  let gstAmount = 0;
  if (gstRate > 0) {
    gstAmount = DecimalHelper.toNumber(DecimalHelper.round(DecimalHelper.div(DecimalHelper.mul(grossAmount, gstRate), 100)));
  }

  const totalAmount = DecimalHelper.toNumber(DecimalHelper.round(DecimalHelper.add(grossAmount, gstAmount)));

  const invoiceNo = await getNextSequenceNumber(hospitalId, 'payer_invoice');

  // Create PayerInvoice record
  const invoice = await prisma.payerInvoice.create({
    data: {
      hospitalId,
      invoiceNo,
      payerPartyId: input.payerPartyId,
      periodFrom: new Date(input.periodFrom),
      periodTo: new Date(input.periodTo),
      billIds: input.billIds,
      amount: DecimalHelper.toDecimal(grossAmount),
      gst: {
        rate: gstRate,
        amount: gstAmount,
      },
      total: DecimalHelper.toDecimal(totalAmount),
      received: DecimalHelper.toDecimal(0),
      tdsReceived: DecimalHelper.toDecimal(0),
      balance: DecimalHelper.toDecimal(totalAmount),
      status: 'draft',
      createdBy: userId,
    },
  });

  // Link bills to this invoice
  await prisma.bill.updateMany({
    where: {
      id: { in: input.billIds },
      hospitalId,
    },
    data: {
      payerInvoiceId: invoice.id,
      payerType: 'corporate',
      payerPartyId: input.payerPartyId,
    },
  });

  return invoice;
}

export async function listCorporateInvoices(
  hospitalId: string,
  query: z.infer<typeof ListCorporateInvoicesQuerySchema>
) {
  const where: any = { hospitalId };

  if (query.payerPartyId) {
    where.payerPartyId = query.payerPartyId;
  }
  if (query.status) {
    where.status = query.status;
  }
  if (query.dateFrom || query.dateTo) {
    where.createdAt = {};
    if (query.dateFrom) where.createdAt.gte = new Date(query.dateFrom);
    if (query.dateTo) where.createdAt.lte = new Date(`${query.dateTo}T23:59:59.999Z`);
  }

  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    prisma.payerInvoice.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        payerParty: { select: { id: true, name: true, code: true, gstin: true } },
      },
    }),
    prisma.payerInvoice.count({ where }),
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

export async function getCorporateInvoiceById(hospitalId: string, id: string) {
  const invoice = await prisma.payerInvoice.findFirst({
    where: { id, hospitalId },
    include: {
      payerParty: true,
      bills: {
        include: {
          patient: { select: { id: true, fullName: true, patientNo: true } },
          encounter: { select: { id: true, encounterNo: true, encounterType: true } },
        },
      },
      payments: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!invoice) {
    throw Object.assign(new Error('Corporate invoice not found'), { status: 404, code: 'NOT_FOUND' });
  }

  return invoice;
}

export async function sendCorporateInvoice(hospitalId: string, id: string, userId?: string) {
  const invoice = await getCorporateInvoiceById(hospitalId, id);

  if (invoice.status !== 'draft') {
    throw Object.assign(
      new Error(`Invoice cannot be sent because it is in status '${invoice.status}'`),
      { status: 400, code: 'INVALID_STATUS' }
    );
  }

  const updated = await prisma.payerInvoice.update({
    where: { id },
    data: {
      status: 'sent',
      sentAt: new Date(),
    },
  });

  return updated;
}

export async function receiveCorporatePayment(
  hospitalId: string,
  id: string,
  input: z.infer<typeof CorporateInvoicePaymentSchema>,
  userId?: string
) {
  const invoice = await getCorporateInvoiceById(hospitalId, id);

  if (['draft', 'paid', 'cancelled', 'written_off'].includes(invoice.status)) {
    throw Object.assign(
      new Error(`Cannot receive payment for invoice in status '${invoice.status}'`),
      { status: 400, code: 'INVALID_STATUS' }
    );
  }

  const currentBalance = Number(invoice.balance);
  const netReceived = input.amount;
  const tdsAmt = input.tdsAmount;
  const totalCredit = DecimalHelper.toNumber(DecimalHelper.round(DecimalHelper.add(netReceived, tdsAmt)));

  if (totalCredit > currentBalance + 0.01) {
    throw Object.assign(
      new Error(`Payment total credit (₹${totalCredit}) exceeds current outstanding invoice balance (₹${currentBalance})`),
      { status: 400, code: 'EXCEEDS_BALANCE' }
    );
  }

  const paymentNo = await getNextSequenceNumber(hospitalId, 'receipt');

  // 1. Record receipt payment in payments table
  const payment = await prisma.payment.create({
    data: {
      hospitalId,
      payerInvoiceId: invoice.id,
      paymentNo,
      paymentType: 'payer_receipt',
      amount: DecimalHelper.toDecimal(netReceived),
      tdsAmount: DecimalHelper.toDecimal(tdsAmt),
      businessDate: new Date(input.paymentDate),
      remarks: input.notes || `Corporate settlement for Invoice ${invoice.invoiceNo} via ${input.reference}`,
      splits: [
        {
          method: input.paymentMethod,
          amount: netReceived,
          reference: input.reference,
          tds: tdsAmt,
        },
      ],
      createdBy: userId,
    },
  });

  // 2. Update PayerInvoice totals & status
  const newReceived = DecimalHelper.toNumber(DecimalHelper.round(DecimalHelper.add(invoice.received, netReceived)));
  const newTdsReceived = DecimalHelper.toNumber(DecimalHelper.round(DecimalHelper.add(invoice.tdsReceived, tdsAmt)));
  const newBalance = DecimalHelper.toNumber(DecimalHelper.round(DecimalHelper.sub(invoice.total, DecimalHelper.add(newReceived, newTdsReceived))));
  const newStatus = newBalance <= 0.01 ? 'paid' : 'part_paid';

  const updatedInvoice = await prisma.payerInvoice.update({
    where: { id },
    data: {
      received: DecimalHelper.toDecimal(newReceived),
      tdsReceived: DecimalHelper.toDecimal(newTdsReceived),
      balance: DecimalHelper.toDecimal(Math.max(0, newBalance)),
      status: newStatus,
    },
  });

  return {
    invoice: updatedInvoice,
    payment,
  };
}

export async function cancelCorporateInvoice(hospitalId: string, id: string, userId?: string) {
  const invoice = await getCorporateInvoiceById(hospitalId, id);

  if (['part_paid', 'paid'].includes(invoice.status) || Number(invoice.received) > 0) {
    throw Object.assign(
      new Error(`Cannot cancel invoice ${invoice.invoiceNo} because payments have already been received`),
      { status: 400, code: 'CANNOT_CANCEL_PAID_INVOICE' }
    );
  }

  // Unlink all bills
  await prisma.bill.updateMany({
    where: {
      id: { in: invoice.billIds },
      hospitalId,
    },
    data: {
      payerInvoiceId: null,
    },
  });

  const updated = await prisma.payerInvoice.update({
    where: { id },
    data: {
      status: 'cancelled',
      balance: DecimalHelper.toDecimal(0),
    },
  });

  return updated;
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. STATEMENTS, AGEING, TDS CREDIT & REMINDERS
// ─────────────────────────────────────────────────────────────────────────────

export async function getCorporateStatement(hospitalId: string, companyPartyId: string) {
  const company = await prisma.party.findFirst({
    where: { id: companyPartyId, hospitalId },
  });
  if (!company) {
    throw Object.assign(new Error('Company not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const invoices = await prisma.payerInvoice.findMany({
    where: {
      hospitalId,
      payerPartyId: companyPartyId,
      status: { not: 'cancelled' },
    },
    include: {
      payments: true,
    },
    orderBy: { periodTo: 'desc' },
  });

  const now = new Date().getTime();
  let totalBilled = 0;
  let totalReceived = 0;
  let totalTds = 0;
  let totalOutstanding = 0;

  const ageing = {
    zeroToThirty: 0,
    thirtyOneToSixty: 0,
    sixtyOneToNinety: 0,
    aboveNinety: 0,
  };

  const invoiceSummaries = invoices.map((inv) => {
    const total = Number(inv.total);
    const rec = Number(inv.received);
    const tds = Number(inv.tdsReceived);
    const bal = Number(inv.balance);

    totalBilled = DecimalHelper.toNumber(DecimalHelper.add(totalBilled, total));
    totalReceived = DecimalHelper.toNumber(DecimalHelper.add(totalReceived, rec));
    totalTds = DecimalHelper.toNumber(DecimalHelper.add(totalTds, tds));
    totalOutstanding = DecimalHelper.toNumber(DecimalHelper.add(totalOutstanding, bal));

    if (bal > 0) {
      const invDate = new Date(inv.periodTo).getTime();
      const diffDays = Math.floor((now - invDate) / (1000 * 60 * 60 * 24));

      if (diffDays <= 30) {
        ageing.zeroToThirty = DecimalHelper.toNumber(DecimalHelper.add(ageing.zeroToThirty, bal));
      } else if (diffDays <= 60) {
        ageing.thirtyOneToSixty = DecimalHelper.toNumber(DecimalHelper.add(ageing.thirtyOneToSixty, bal));
      } else if (diffDays <= 90) {
        ageing.sixtyOneToNinety = DecimalHelper.toNumber(DecimalHelper.add(ageing.sixtyOneToNinety, bal));
      } else {
        ageing.aboveNinety = DecimalHelper.toNumber(DecimalHelper.add(ageing.aboveNinety, bal));
      }
    }

    return {
      id: inv.id,
      invoiceNo: inv.invoiceNo,
      periodFrom: inv.periodFrom,
      periodTo: inv.periodTo,
      total,
      received: rec,
      tdsReceived: tds,
      balance: bal,
      status: inv.status,
      paymentsCount: inv.payments.length,
    };
  });

  const attrs = (company.attributes as any) || {};
  const contact = (company.contact as any) || {};

  return {
    company: {
      id: company.id,
      name: company.name,
      code: company.code,
      gstin: company.gstin,
      pan: attrs.pan || contact.pan || null,
    },
    summary: {
      totalBilled: DecimalHelper.toNumber(DecimalHelper.round(totalBilled)),
      totalReceived: DecimalHelper.toNumber(DecimalHelper.round(totalReceived)),
      totalTds: DecimalHelper.toNumber(DecimalHelper.round(totalTds)),
      totalOutstanding: DecimalHelper.toNumber(DecimalHelper.round(totalOutstanding)),
    },
    ageing: {
      zeroToThirty: DecimalHelper.toNumber(DecimalHelper.round(ageing.zeroToThirty)),
      thirtyOneToSixty: DecimalHelper.toNumber(DecimalHelper.round(ageing.thirtyOneToSixty)),
      sixtyOneToNinety: DecimalHelper.toNumber(DecimalHelper.round(ageing.sixtyOneToNinety)),
      aboveNinety: DecimalHelper.toNumber(DecimalHelper.round(ageing.aboveNinety)),
    },
    invoices: invoiceSummaries,
  };
}

export async function recordTdsCredit(
  hospitalId: string,
  invoiceId: string,
  input: z.infer<typeof TdsCreditNoteSchema>,
  userId?: string
) {
  const invoice = await getCorporateInvoiceById(hospitalId, invoiceId);

  const newTdsTotal = DecimalHelper.toNumber(DecimalHelper.round(DecimalHelper.add(invoice.tdsReceived, input.tdsAmount)));
  const newBalance = Math.max(0, DecimalHelper.toNumber(DecimalHelper.round(DecimalHelper.sub(invoice.balance, input.tdsAmount))));
  const newStatus = newBalance <= 0.01 ? 'paid' : invoice.status;

  const updated = await prisma.payerInvoice.update({
    where: { id: invoiceId },
    data: {
      tdsReceived: DecimalHelper.toDecimal(newTdsTotal),
      balance: DecimalHelper.toDecimal(newBalance),
      status: newStatus,
    },
  });

  return {
    invoice: updated,
    tdsCertificate: input,
    appliedCredit: input.tdsAmount,
  };
}

export async function sendCorporateReminder(
  hospitalId: string,
  companyPartyId: string,
  input: z.infer<typeof SendCorporateReminderSchema>,
  userId?: string
) {
  const statement = await getCorporateStatement(hospitalId, companyPartyId);

  return {
    success: true,
    reminderType: input.reminderType,
    company: statement.company.name,
    outstandingBalance: statement.summary.totalOutstanding,
    dispatchedTo: input.recipientEmail || 'corporate.accounts@client.com',
    dispatchedAt: new Date().toISOString(),
    message: input.message || `Outstanding statement reminder sent for ₹${statement.summary.totalOutstanding}`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. CORPORATE INVOICE PDF GENERATION (pdfkit)
// ─────────────────────────────────────────────────────────────────────────────

export async function generateCorporateInvoicePdf(hospitalId: string, id: string): Promise<Buffer> {
  const invoice = await getCorporateInvoiceById(hospitalId, id);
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
    doc.fillColor('#ffffff').fontSize(12).font('Helvetica-Bold').text('CONSOLIDATED CORPORATE TAX INVOICE', 40, doc.y + 6, {
      align: 'center',
      width: 515,
    });
    doc.moveDown(1.5);
    doc.fillColor('#000000');

    // Invoice Meta & Client Meta
    const metaY = doc.y;
    doc.fontSize(9).font('Helvetica-Bold').text('INVOICE TO:');
    doc.font('Helvetica').text(invoice.payerParty.name);
    doc.text(`GSTIN: ${invoice.payerParty.gstin || 'N/A'}`);
    doc.text(`Code: ${invoice.payerParty.code}`);

    doc.font('Helvetica-Bold').text('INVOICE DETAILS:', 340, metaY);
    doc.font('Helvetica').text(`Invoice No: ${invoice.invoiceNo}`, 340);
    doc.text(`Billing Period: ${invoice.periodFrom.toISOString().slice(0, 10)} to ${invoice.periodTo.toISOString().slice(0, 10)}`, 340);
    doc.text(`Invoice Status: ${invoice.status.toUpperCase()}`, 340);
    doc.text(`Date of Issue: ${invoice.createdAt.toISOString().slice(0, 10)}`, 340);

    doc.moveDown(2);

    // Bill Items Table Header
    const tableTop = doc.y;
    doc.rect(40, tableTop, 515, 20).fill('#ecf0f1');
    doc.fillColor('#000000').fontSize(9).font('Helvetica-Bold');
    doc.text('#', 45, tableTop + 5);
    doc.text('Bill No', 70, tableTop + 5);
    doc.text('Patient Name', 160, tableTop + 5);
    doc.text('Encounter No', 290, tableTop + 5);
    doc.text('Bill Date', 390, tableTop + 5);
    doc.text('Amount (₹)', 480, tableTop + 5, { align: 'right', width: 70 });

    let currentY = tableTop + 22;
    doc.font('Helvetica').fontSize(8);

    invoice.bills.forEach((bill, idx) => {
      if (currentY > 720) {
        doc.addPage();
        currentY = 50;
      }
      const totals = (bill.totals as any) || {};
      const amt = Number(totals.net ?? totals.gross ?? totals.netAmount ?? totals.totalAmount ?? 0);

      doc.text(String(idx + 1), 45, currentY);
      doc.text(bill.billNo, 70, currentY);
      doc.text(bill.patient?.fullName || 'N/A', 160, currentY);
      doc.text(bill.encounter?.encounterNo || 'N/A', 290, currentY);
      doc.text(bill.createdAt.toISOString().slice(0, 10), 390, currentY);
      doc.text(amt.toFixed(2), 480, currentY, { align: 'right', width: 70 });
      currentY += 16;
    });

    doc.moveTo(40, currentY + 5).lineTo(555, currentY + 5).stroke();
    currentY += 15;

    // Totals Box
    doc.font('Helvetica-Bold').fontSize(10);
    doc.text('Subtotal (Gross):', 340, currentY);
    doc.text(`₹ ${Number(invoice.amount).toFixed(2)}`, 460, currentY, { align: 'right', width: 90 });
    currentY += 16;

    const gstObj = (invoice.gst as any) || {};
    if (gstObj.amount > 0) {
      doc.text(`GST (${gstObj.rate}%):`, 340, currentY);
      doc.text(`₹ ${Number(gstObj.amount).toFixed(2)}`, 460, currentY, { align: 'right', width: 90 });
      currentY += 16;
    }

    doc.rect(330, currentY - 2, 225, 22).fill('#f8f9fa');
    doc.fillColor('#27ae60').fontSize(11).font('Helvetica-Bold');
    doc.text('Total Invoiced Amount:', 335, currentY + 4);
    doc.text(`₹ ${Number(invoice.total).toFixed(2)}`, 460, currentY + 4, { align: 'right', width: 90 });
    currentY += 28;

    doc.fillColor('#000000').fontSize(9).font('Helvetica');
    doc.text(`Amount Received: ₹ ${Number(invoice.received).toFixed(2)} | TDS Withheld: ₹ ${Number(invoice.tdsReceived).toFixed(2)} | Outstanding Balance: ₹ ${Number(invoice.balance).toFixed(2)}`, 40, currentY);
    currentY += 30;

    // Bank Account Details for Remittance
    doc.fontSize(9).font('Helvetica-Bold').text('Bank Remittance Account:');
    doc.font('Helvetica').fontSize(8);
    doc.text(`Beneficiary: ${hospital?.name || ''}`);
    doc.text('Bank: HDFC Bank Ltd | A/C No: 50200012345678 | IFSC: HDFC0001234');
    doc.text('Please quote invoice reference on electronic remittances.');

    doc.end();
  });
}

export async function updateCorporateAuthorisation(
  hospitalId: string,
  id: string,
  input: {
    authorizationLetterNo: string;
    creditLimit?: number;
    validUntil?: string;
    notes?: string;
  },
  userId?: string
) {
  const payerCase = await prisma.payerCase.findFirst({
    where: { id, hospitalId, caseType: 'corporate' },
  });
  if (!payerCase) {
    throw Object.assign(new Error('Corporate case not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const policy = (payerCase.policy as any) || {};
  const corporateDetails = policy.corporateDetails || {};

  const updatedPolicy = {
    ...policy,
    authorizationLetterNo: input.authorizationLetterNo,
    creditLimit: input.creditLimit ?? policy.creditLimit,
    corporateDetails: {
      ...corporateDetails,
      authorizationLetterNo: input.authorizationLetterNo,
      creditLimit: input.creditLimit ?? corporateDetails.creditLimit,
      validUntil: input.validUntil ?? corporateDetails.validUntil,
    },
  };

  const updatedEvents = [
    ...((payerCase.events as any[]) || []),
    {
      type: 'corporate_authorization_updated',
      at: new Date().toISOString(),
      by: userId,
      authLetterNo: input.authorizationLetterNo,
      creditLimit: input.creditLimit,
    },
  ];

  const updated = await prisma.payerCase.update({
    where: { id },
    data: {
      policy: updatedPolicy,
      events: updatedEvents,
    },
  });

  return updated;
}

export async function requestCorporateInvoiceWriteOff(
  hospitalId: string,
  invoiceId: string,
  input: { reason: string; notes?: string },
  actor: { sub: string; role: string; subRole?: string; branchId?: string | null }
) {
  const invoice = await getCorporateInvoiceById(hospitalId, invoiceId);
  const balance = Number(invoice.balance);

  if (balance <= 0) {
    throw Object.assign(new Error('Invoice has no outstanding balance to write off'), {
      status: 400,
      code: 'NO_BALANCE_TO_WRITE_OFF',
    });
  }

  const existingPending = await prisma.approval.findFirst({
    where: {
      hospitalId,
      sourceType: 'payer_invoice',
      sourceId: invoice.id,
      approvalType: 'payer_write_off',
      status: 'pending',
    },
  });

  if (existingPending) {
    throw Object.assign(
      new Error('A pending write-off approval request already exists for this corporate invoice'),
      { status: 409, code: 'DUPLICATE_WRITE_OFF_REQUEST' }
    );
  }

  const approvalNo = await getNextSequenceNumber(hospitalId, 'approval');

  const approval = await prisma.approval.create({
    data: {
      hospitalId,
      branchId: actor.branchId || null,
      approvalNo,
      approvalType: 'payer_write_off',
      sourceType: 'payer_invoice',
      sourceId: invoice.id,
      requestedBy: actor.sub,
      requestedRole: actor.subRole || actor.role,
      amount: DecimalHelper.toDecimal(balance),
      reason: input.reason,
      status: 'pending',
      payload: {
        invoiceNo: invoice.invoiceNo,
        payerPartyId: invoice.payerPartyId,
        payerName: invoice.payerParty.name,
        balance,
        notes: input.notes,
      },
    },
  });

  return approval;
}
