import { toDateOnly, addDays, formatDateIn } from '../../utils/dates';
import crypto from 'crypto';
import { prisma } from '../../db/prisma';
import { logger } from '../../utils/logger';
import { audit } from '../../utils/audit';
import { allocateNumber } from '../../utils/numbering';
import { calculateGst } from '../../utils/gst';
import { generateInvoicePdf } from '../../utils/pdf';
import { sendTemplatedEmail } from '../../utils/mailer';
import { buildExcelBuffer } from '../../utils/excel';
import { parsePagination, paginatedResponse } from '../../utils/pagination';
import { decryptSecret, isEncrypted } from '../../utils/crypto';
import type {
  CreateInvoiceInput, UpdateInvoiceInput, RecordPaymentInput,
  CancelInvoiceInput, GenerateRenewalsInput, InvoiceFilterInput,
} from './billing.schemas';

// ─── Create invoice ────────────────────────────────────────────────────────────
async function billingSettings(): Promise<{ gstPercent: number; paymentTermsDays: number }> {
  const row = await prisma.platformSetting.findUnique({ where: { key: 'billing' } });
  const v = (row?.value ?? {}) as Record<string, unknown>;
  return { gstPercent: Number(v.gst_percent ?? 18), paymentTermsDays: Number(v.payment_terms_days ?? 7) };
}

// Period end for a cycle: one month / one year from the start, minus a day
function periodEnd(from: Date, cycle: string): Date {
  const end = new Date(from);
  if (cycle === 'yearly') end.setUTCFullYear(end.getUTCFullYear() + 1);
  else end.setUTCMonth(end.getUTCMonth() + 1);
  return addDays(end, -1);
}

export async function createInvoice(data: CreateInvoiceInput, actorId: string) {
  const hospital = await prisma.hospital.findUnique({ where: { id: data.hospitalId } });
  if (!hospital) throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });
  if (hospital.status === 'terminated') throw Object.assign(new Error('Cannot invoice a terminated hospital'), { status: 409, code: 'INVALID_STATUS' });

  const planId = data.planId ?? hospital.planId;
  const plan = await prisma.plan.findUnique({ where: { id: planId } });
  if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404, code: 'NOT_FOUND' });

  const settings = await billingSettings();
  const billingCycle = data.billingCycle ?? hospital.billingCycle;
  const planPrice = Number(billingCycle === 'yearly' ? plan.priceYearly : plan.priceMonthly);
  const amount = data.amount ?? planPrice;
  if (data.discount > amount) throw Object.assign(new Error('Discount cannot exceed the amount'), { status: 400, code: 'VALIDATION_ERROR' });
  const gstPercent = data.gstPercent ?? settings.gstPercent;

  // Period follows on from the current subscription, or starts today
  const today = toDateOnly();
  const periodFrom = data.periodFrom
    ? toDateOnly(new Date(data.periodFrom))
    : hospital.subscriptionEndsAt && hospital.subscriptionEndsAt >= today ? addDays(hospital.subscriptionEndsAt, 1) : today;
  const periodTo = data.periodTo ? toDateOnly(new Date(data.periodTo)) : periodEnd(periodFrom, billingCycle);
  if (periodTo < periodFrom) throw Object.assign(new Error('Period to must be on or after period from'), { status: 400, code: 'VALIDATION_ERROR' });
  const dueDate = data.dueDate ? toDateOnly(new Date(data.dueDate)) : addDays(today, settings.paymentTermsDays);

  const gst = await calculateGst(amount, data.discount, gstPercent, hospital.state);

  // Number and insert in one transaction, so a failed insert never skips a number (spec 14.2)
  const invoice = await prisma.$transaction(async (tx) => tx.invoice.create({
    data: {
      invoiceNo: await allocateNumber(tx, 'invoice'),
      hospitalId: data.hospitalId,
      planId,
      billingCycle,
      periodFrom,
      periodTo,
      amount,
      discount: data.discount,
      discountReason: data.discountReason,
      taxableAmount: gst.taxableAmount,
      gstPercent,
      cgst: gst.cgst,
      sgst: gst.sgst,
      igst: gst.igst,
      total: gst.total,
      status: 'draft',
      dueDate,
      notes: data.notes ?? data.description,
      createdBy: actorId,
      updatedBy: actorId,
    },
  }));
  const invoiceNo = invoice.invoiceNo;

  await audit({
    userId: actorId, hospitalId: data.hospitalId, action: 'invoice.create', module: 'billing', entityId: invoice.id,
    newValues: {
      invoiceNo, total: Number(gst.total),
      ...(data.amount !== undefined && data.amount !== planPrice && { amountChangedFrom: planPrice, amountReason: data.amountReason ?? null }),
    },
  });

  // "Save and issue" goes through the same path as Issue, so the INVOICE_ISSUED email is sent
  if (!data.isDraft) await issueInvoice(invoice.id, actorId);

  return prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id }, include: { hospital: true, plan: true } });
}

function buildInvoiceWhere(query: Partial<InvoiceFilterInput>): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  if (query.search) {
    where.OR = [
      { invoiceNo: { contains: query.search, mode: 'insensitive' } },
      { hospital: { name: { contains: query.search, mode: 'insensitive' } } },
    ];
  }
  if (query.status) where.status = query.status;
  if (query.hospitalId) where.hospitalId = query.hospitalId;
  if (query.planId) where.planId = query.planId;
  // Period filter: invoices whose billing period overlaps the given range
  if (query.periodFrom) where.periodTo = { gte: new Date(query.periodFrom) };
  if (query.periodTo) where.periodFrom = { lte: new Date(query.periodTo) };
  if (query.dueDateFrom || query.dueDateTo) {
    where.dueDate = {
      ...(query.dueDateFrom && { gte: new Date(query.dueDateFrom) }),
      ...(query.dueDateTo && { lte: new Date(query.dueDateTo) }),
    };
  }
  return where;
}

export async function listInvoices(query: InvoiceFilterInput) {
  const { skip, take, page, limit } = parsePagination(query);
  const where = buildInvoiceWhere(query);

  const sortField = ['invoiceNo', 'total', 'dueDate', 'createdAt', 'status', 'paidAt'].includes(query.sort ?? '') ? query.sort : 'createdAt';
  const orderBy = { [sortField as string]: query.order ?? 'desc' };

  const [invoices, total] = await Promise.all([
    prisma.invoice.findMany({
      where, skip, take, orderBy,
      include: {
        hospital: { select: { name: true, code: true, enabledModules: true } },
        plan: { select: { name: true, modules: true } },
      },
    }),
    prisma.invoice.count({ where }),
  ]);

  return paginatedResponse(invoices, total, page, limit);
}

// ─── Get invoice ───────────────────────────────────────────────────────────────
export async function getInvoice(id: string) {
  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: { hospital: true, plan: true },
  });
  if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404, code: 'NOT_FOUND' });
  return {
    ...invoice,
    allocatedModules: (invoice.hospital?.enabledModules as string[]) || (invoice.plan?.modules as string[]) || [],
  };
}

// ─── Update draft invoice ──────────────────────────────────────────────────────
export async function updateInvoice(id: string, data: UpdateInvoiceInput, actorId: string) {
  const invoice = await prisma.invoice.findUnique({ where: { id }, include: { hospital: true } });
  if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404, code: 'NOT_FOUND' });
  if (invoice.status !== 'draft') throw Object.assign(new Error('Only draft invoices can be edited'), { status: 422, code: 'INVALID_STATUS' });

  const amount = data.amount ?? Number(invoice.amount);
  const discount = data.discount ?? Number(invoice.discount);
  const gstPercent = data.gstPercent ?? Number(invoice.gstPercent);
  if (discount > amount) throw Object.assign(new Error('Discount cannot exceed the amount'), { status: 400, code: 'VALIDATION_ERROR' });
  const gst = await calculateGst(amount, discount, gstPercent, invoice.hospital.state);

  const updated = await prisma.invoice.update({
    where: { id },
    data: {
      ...(data.planId && { planId: data.planId }),
      ...(data.billingCycle && { billingCycle: data.billingCycle }),
      ...(data.periodFrom && { periodFrom: toDateOnly(new Date(data.periodFrom)) }),
      ...(data.periodTo && { periodTo: toDateOnly(new Date(data.periodTo)) }),
      amount, discount, discountReason: data.discountReason,
      taxableAmount: gst.taxableAmount, gstPercent,
      cgst: gst.cgst, sgst: gst.sgst, igst: gst.igst, total: gst.total,
      ...(data.dueDate && { dueDate: toDateOnly(new Date(data.dueDate)) }),
      ...(data.notes !== undefined && { notes: data.notes }),
      updatedBy: actorId,
    },
  });

  await audit({ userId: actorId, hospitalId: invoice.hospitalId, action: 'invoice.update', module: 'billing', entityId: id, newValues: data });
  return updated;
}

// ─── Issue invoice ─────────────────────────────────────────────────────────────
export async function issueInvoice(id: string, actorId: string) {
  const invoice = await prisma.invoice.findUnique({ where: { id }, include: { hospital: true } });
  if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404, code: 'NOT_FOUND' });
  if (invoice.status !== 'draft') throw Object.assign(new Error('Only draft invoices can be issued'), { status: 422, code: 'INVALID_STATUS' });

  const issued = await prisma.invoice.update({
    where: { id },
    data: { status: 'issued', issueDate: toDateOnly(), updatedBy: actorId },
  });

  // Generate PDF and email
  try {
    const pdfBuffer = await generateInvoicePdf(id);
    await sendTemplatedEmail('INVOICE_ISSUED', invoice.hospital.email, {
      hospital_name: invoice.hospital.name,
      invoice_no: invoice.invoiceNo,
      total: `₹${Number(invoice.total).toFixed(2)}`,
      due_date: formatDateIn(invoice.dueDate),
    }, [{ filename: `${invoice.invoiceNo}.pdf`, content: pdfBuffer, contentType: 'application/pdf' }]);
  } catch (err) {
    // Email failure should not block the issue action
    logger.error({ err, invoiceId: id }, 'Failed to email issued invoice');
  }

  await audit({ userId: actorId, hospitalId: invoice.hospitalId, action: 'invoice.issued', module: 'billing', entityId: id });
  return issued;
}

// ─── Download PDF ──────────────────────────────────────────────────────────────
export async function downloadInvoicePdf(id: string): Promise<Buffer> {
  await prisma.invoice.findUniqueOrThrow({ where: { id } });
  return generateInvoicePdf(id);
}

// ─── Email invoice ─────────────────────────────────────────────────────────────
export async function emailInvoice(id: string, actorId: string) {
  const invoice = await prisma.invoice.findUnique({ where: { id }, include: { hospital: true } });
  if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404, code: 'NOT_FOUND' });
  if (!['issued', 'overdue', 'paid'].includes(invoice.status)) {
    throw Object.assign(new Error('Only issued, overdue or paid invoices can be emailed'), { status: 409, code: 'INVALID_STATUS' });
  }

  const pdfBuffer = await generateInvoicePdf(id);
  await sendTemplatedEmail('INVOICE_ISSUED', invoice.hospital.email, {
    hospital_name: invoice.hospital.name,
    invoice_no: invoice.invoiceNo,
    total: `₹${Number(invoice.total).toFixed(2)}`,
    due_date: formatDateIn(invoice.dueDate),
  }, [{ filename: `${invoice.invoiceNo}.pdf`, content: pdfBuffer, contentType: 'application/pdf' }]);

  await audit({ userId: actorId, hospitalId: invoice.hospitalId, action: 'invoice.emailed', module: 'billing', entityId: id });
}

// ─── Record payment ────────────────────────────────────────────────────────────
// actorId is null when the payment comes from the gateway webhook
export async function recordPayment(id: string, data: RecordPaymentInput, actorId: string | null) {
  const invoice = await prisma.invoice.findUnique({ where: { id }, include: { hospital: true } });
  if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404, code: 'NOT_FOUND' });
  if (invoice.status === 'draft') {
    await issueInvoice(id, actorId ?? invoice.createdBy ?? 'system');
  } else if (!['issued', 'overdue'].includes(invoice.status)) {
    throw Object.assign(new Error('Invoice must be issued or overdue to record payment'), { status: 422, code: 'INVALID_STATUS' });
  }
  if (invoice.paidAt) throw Object.assign(new Error('Payment already recorded'), { status: 409, code: 'ALREADY_PAID' });

  // One payment per invoice, for the full amount (spec 7.3)
  if (Math.round(data.amount * 100) !== Math.round(Number(invoice.total) * 100)) {
    throw Object.assign(new Error(`Amount must equal the invoice total (${Number(invoice.total).toFixed(2)})`), { status: 400, code: 'AMOUNT_MISMATCH' });
  }

  const paymentDate = new Date(data.paymentDate);
  if (Number.isNaN(paymentDate.getTime())) throw Object.assign(new Error('Invalid payment date'), { status: 400, code: 'INVALID_DATE' });
  if (paymentDate > new Date()) throw Object.assign(new Error('Payment date cannot be in the future'), { status: 400, code: 'INVALID_DATE' });

  await prisma.$transaction(async (tx) => {
    await tx.invoice.update({
      where: { id },
      data: {
        status: 'paid',
        paidAt: paymentDate,
        paymentMode: data.mode,
        paymentReference: data.referenceNo,
        paymentRemarks: data.remarks,
        updatedBy: actorId,
      },
    });

    // Update hospital: extend subscription, re-activate if needed
    const hospitalUpdate: Record<string, unknown> = {
      subscriptionEndsAt: invoice.periodTo,
      updatedBy: actorId,
    };
    if (['trial', 'grace', 'suspended'].includes(invoice.hospital.status)) {
      hospitalUpdate.status = 'active';
      hospitalUpdate.suspendedAt = null;
      hospitalUpdate.statusReason = null;
    }
    await tx.hospital.update({ where: { id: invoice.hospitalId }, data: hospitalUpdate });
  });

  // Send receipt email
  await sendTemplatedEmail('PAYMENT_RECEIPT', invoice.hospital.email, {
    hospital_name: invoice.hospital.name,
    invoice_no: invoice.invoiceNo,
    amount: `₹${Number(invoice.total).toFixed(2)}`,
    paid_on: formatDateIn(toDateOnly(paymentDate)),
  });

  await audit({
    userId: actorId, hospitalId: invoice.hospitalId, action: 'invoice.paid', module: 'billing',
    entityId: id, newValues: { mode: data.mode, amount: data.amount, reference: data.referenceNo ?? null },
  });
  if (invoice.hospital.status !== 'active' && invoice.hospital.status !== 'terminated') {
    await audit({
      userId: actorId, hospitalId: invoice.hospitalId, action: 'hospital.status_change', module: 'hospitals',
      entityId: invoice.hospitalId, oldValues: { status: invoice.hospital.status }, newValues: { status: 'active', reason: 'payment_recorded' },
    });
  }
}

// ─── Send reminder ─────────────────────────────────────────────────────────────
export async function sendReminder(id: string, actorId: string | null) {
  const invoice = await prisma.invoice.findUnique({ where: { id }, include: { hospital: true } });
  if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404, code: 'NOT_FOUND' });
  if (!['issued', 'overdue'].includes(invoice.status)) {
    throw Object.assign(new Error('Reminders can only be sent for issued or overdue invoices'), { status: 409, code: 'INVALID_STATUS' });
  }

  const daysOverdue = invoice.dueDate
    ? Math.floor((Date.now() - new Date(invoice.dueDate).getTime()) / 86400000)
    : 0;
  const daysText = daysOverdue > 0 ? `${daysOverdue} days overdue` : daysOverdue === 0 ? 'due today' : `due in ${-daysOverdue} days`;

  await sendTemplatedEmail('PAYMENT_REMINDER', invoice.hospital.email, {
    hospital_name: invoice.hospital.name,
    invoice_no: invoice.invoiceNo,
    total: `₹${Number(invoice.total).toFixed(2)}`,
    due_date: formatDateIn(invoice.dueDate),
    days: daysText,
  });

  await prisma.invoice.update({
    where: { id },
    data: { remindersSent: { increment: 1 }, lastReminderAt: new Date() },
  });

  await audit({ userId: actorId, hospitalId: invoice.hospitalId, action: 'invoice.reminder_sent', module: 'billing', entityId: id });
}

// ─── Cancel invoice ────────────────────────────────────────────────────────────
export async function cancelInvoice(id: string, data: CancelInvoiceInput, actorId: string) {
  const invoice = await prisma.invoice.findUnique({ where: { id } });
  if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404, code: 'NOT_FOUND' });
  if (invoice.status === 'paid') throw Object.assign(new Error('Paid invoices cannot be cancelled'), { status: 422, code: 'INVALID_STATUS' });
  if (invoice.status === 'cancelled') throw Object.assign(new Error('Invoice already cancelled'), { status: 422, code: 'ALREADY_CANCELLED' });
  // Lifecycle 7.4: only draft and issued invoices can be cancelled
  if (!['draft', 'issued'].includes(invoice.status)) {
    throw Object.assign(new Error(`A ${invoice.status} invoice cannot be cancelled`), { status: 422, code: 'INVALID_STATUS' });
  }

  await prisma.invoice.update({
    where: { id },
    data: { status: 'cancelled', cancelledReason: data.reason, updatedBy: actorId },
  });

  await audit({ userId: actorId, action: 'invoice.cancelled', module: 'billing', entityId: id, newValues: { reason: data.reason } });
}

// ─── Generate renewal invoices ─────────────────────────────────────────────────
/**
 * "Generate renewal invoices" (spec 7.1): a draft invoice for every hospital whose current
 * period ends within the next N days — paid subscriptions (active / grace) and trials. The
 * next period follows on from the subscription (or trial) end. A hospital is skipped when an
 * unpaid or paid invoice already covers that next period.
 */
export async function generateRenewalInvoices(data: GenerateRenewalsInput, actorId: string) {
  const today = toDateOnly();
  const cutoff = addDays(today, data.daysAhead);

  const hospitals = await prisma.hospital.findMany({
    where: {
      OR: [
        { status: { in: ['active', 'grace'] }, subscriptionEndsAt: { gte: today, lte: cutoff } },
        { status: 'trial', trialEndsAt: { gte: today, lte: cutoff } },
      ],
    },
    select: { id: true, status: true, subscriptionEndsAt: true, trialEndsAt: true },
  });

  const created: string[] = [];
  const skipped: string[] = [];
  for (const hospital of hospitals) {
    const currentEnd = (hospital.status === 'trial' ? hospital.trialEndsAt : hospital.subscriptionEndsAt)!;
    const periodFrom = addDays(currentEnd, 1);

    const existing = await prisma.invoice.findFirst({
      where: {
        hospitalId: hospital.id,
        status: { in: ['draft', 'issued', 'overdue', 'paid'] },
        periodFrom: { lte: periodFrom },
        periodTo: { gte: periodFrom },
      },
      select: { id: true },
    });
    if (existing) { skipped.push(hospital.id); continue; }

    const invoice = await createInvoice({
      hospitalId: hospital.id,
      periodFrom: periodFrom.toISOString().slice(0, 10),
      discount: 0,
      isDraft: true,
    }, actorId);
    created.push(invoice.id);
  }

  await audit({
    userId: actorId, action: 'invoice.renewals_generated', module: 'billing',
    newValues: { count: created.length, skipped: skipped.length, daysAhead: data.daysAhead },
  });

  return { generated: created.length, skipped: skipped.length, invoiceIds: created };
}

// ─── Payment gateway webhook ───────────────────────────────────────────────────
export async function handleWebhook(rawBody: string, signature: string) {
  const setting = await prisma.platformSetting.findUnique({ where: { key: 'payment_gateway' } });
  if (!setting) throw Object.assign(new Error('Payment gateway not configured'), { status: 500, code: 'NOT_CONFIGURED' });

  const cfg = setting.value as Record<string, unknown>;
  const encWebhookSecret = String(cfg.webhook_secret ?? '');
  const webhookSecret = isEncrypted(encWebhookSecret) ? decryptSecret(encWebhookSecret) : encWebhookSecret;
  if (!webhookSecret || cfg.enabled === false) {
    throw Object.assign(new Error('Payment gateway webhook is not configured'), { status: 503, code: 'NOT_CONFIGURED' });
  }

  // Razorpay signature: HMAC-SHA256 of the raw request body, verified before any change
  const expected = Buffer.from(crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex'));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    throw Object.assign(new Error('Invalid webhook signature'), { status: 401, code: 'INVALID_SIGNATURE' });
  }

  const payload = JSON.parse(rawBody) as Record<string, unknown>;
  const event = payload.event as string;

  if (event === 'payment.captured' || event === 'order.paid') {
    const paymentEntity = (payload.payload as Record<string, unknown>);
    const orderId = String(((paymentEntity.order as Record<string, Record<string, unknown>> | undefined)?.entity?.['id']) ?? '');
    const paymentId = String(((paymentEntity.payment as Record<string, Record<string, unknown>> | undefined)?.entity?.['id']) ?? '');

    if (orderId) {
      const invoice = await prisma.invoice.findFirst({ where: { gatewayOrderId: orderId } });
      if (invoice && !invoice.paidAt) {
        await recordPayment(invoice.id, {
          paymentDate: new Date().toISOString().split('T')[0],
          amount: Number(invoice.total),
          mode: 'gateway',
          referenceNo: paymentId,
          remarks: `Razorpay payment ${paymentId}`,
        }, null);
      }
    }
  }
}

// ─── Export ────────────────────────────────────────────────────────────────────
export async function exportInvoices(query: Partial<InvoiceFilterInput>): Promise<Buffer> {
  const invoices = await prisma.invoice.findMany({
    where: buildInvoiceWhere(query),
    include: { hospital: { select: { name: true } }, plan: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
  });

  const rows = invoices.map((i) => ({
    invoice_no: i.invoiceNo,
    hospital: i.hospital.name,
    plan: i.plan.name,
    billing_cycle: i.billingCycle,
    period_from: formatDateIn(i.periodFrom),
    period_to: formatDateIn(i.periodTo),
    amount: Number(i.amount),
    discount: Number(i.discount),
    total: Number(i.total),
    gst_percent: Number(i.gstPercent),
    cgst: Number(i.cgst),
    sgst: Number(i.sgst),
    igst: Number(i.igst),
    status: i.status,
    due_date: formatDateIn(i.dueDate),
    paid_on: i.paidAt ? formatDateIn(toDateOnly(i.paidAt)) : '',
  }));

  return buildExcelBuffer('Invoices', [
    { header: 'Invoice No', key: 'invoice_no', width: 20 },
    { header: 'Hospital', key: 'hospital', width: 30 },
    { header: 'Plan', key: 'plan', width: 20 },
    { header: 'Billing Cycle', key: 'billing_cycle', width: 15 },
    { header: 'Period From', key: 'period_from', width: 15 },
    { header: 'Period To', key: 'period_to', width: 15 },
    { header: 'Amount', key: 'amount', width: 15 },
    { header: 'Discount', key: 'discount', width: 12 },
    { header: 'Total', key: 'total', width: 15 },
    { header: 'GST %', key: 'gst_percent', width: 10 },
    { header: 'CGST', key: 'cgst', width: 12 },
    { header: 'SGST', key: 'sgst', width: 12 },
    { header: 'IGST', key: 'igst', width: 12 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Due Date', key: 'due_date', width: 15 },
    { header: 'Paid On', key: 'paid_on', width: 15 },
  ], rows);
}
