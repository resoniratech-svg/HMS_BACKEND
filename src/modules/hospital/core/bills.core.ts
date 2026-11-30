import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { getNextSequenceNumber } from '../common/numbering';
import { requestApproval } from '../approvals/approvals.service';

export interface CreateBillInput {
  branchId?: string | null;
  billType: 'opd' | 'lab' | 'radiology' | 'procedure' | 'ipd_interim' | 'ipd_final' | 'emergency' | 'daycare';
  encounterId: string;
  patientId: string;
  chargeIds: string[];
  payer?: Record<string, any>;
  counterId?: string | null;
  ledgerId?: string | null;
  discountTotal?: number;
  discountReason?: string | null;
  couponId?: string | null;
  couponDiscount?: number;
}

/**
 * Compiles a bill preview and computes financial totals
 */
export async function generateBillPreviewCore(
  hospitalId: string,
  encounterId: string,
  chargeIds: string[],
  discounts?: { additionalDiscount?: number; couponDiscount?: number },
) {
  const charges = await prisma.charge.findMany({
    where: {
      id: { in: chargeIds },
      hospitalId,
      encounterId,
      status: 'unbilled',
    },
  });

  let gross = 0;
  let chargeDiscounts = 0;
  let gst = 0;
  let net = 0;
  let payerShare = 0;
  let patientShare = 0;

  for (const c of charges) {
    const cGross = Number(c.gross);
    const cDiscount = Number(c.discount);
    const cNet = Number(c.net);
    const cGst = Number((cNet - (cGross - cDiscount)).toFixed(2));

    gross += cGross;
    chargeDiscounts += cDiscount;
    gst += Math.max(0, cGst);
    net += cNet;
    payerShare += Number(c.payerShare);
    patientShare += Number(c.patientShare);
  }

  const additionalDiscount = Number(discounts?.additionalDiscount ?? 0);
  const couponDiscount = Number(discounts?.couponDiscount ?? 0);
  const totalDiscount = chargeDiscounts + additionalDiscount + couponDiscount;

  const finalNet = Math.max(0, net - additionalDiscount - couponDiscount);
  const finalPatientShare = Math.max(0, patientShare - additionalDiscount - couponDiscount);

  // Check available deposits for this encounter
  const deposits = await prisma.payment.findMany({
    where: {
      hospitalId,
      encounterId,
      paymentType: 'deposit',
      status: 'done',
    },
  });

  const appliedDeposits = await prisma.payment.findMany({
    where: {
      hospitalId,
      encounterId,
      paymentType: 'deposit_applied',
      status: 'done',
    },
  });

  const refundedDeposits = await prisma.payment.findMany({
    where: {
      hospitalId,
      encounterId,
      paymentType: 'deposit_refund',
      status: 'done',
    },
  });

  const totalDeposited = deposits.reduce((sum, d) => sum + Number(d.amount), 0);
  const totalApplied = appliedDeposits.reduce((sum, d) => sum + Number(d.amount), 0);
  const totalRefunded = refundedDeposits.reduce((sum, d) => sum + Number(d.amount), 0);
  const depositBalance = Math.max(0, totalDeposited - totalApplied - totalRefunded);

  const depositsToApply = Math.min(depositBalance, finalPatientShare);
  const balanceToCollect = Math.max(0, finalPatientShare - depositsToApply);
  const refundDue = depositBalance > finalPatientShare ? depositBalance - finalPatientShare : 0;

  return {
    charges,
    totals: {
      gross: Number(gross.toFixed(2)),
      discount: Number(totalDiscount.toFixed(2)),
      coupon: Number(couponDiscount.toFixed(2)),
      gst: Number(gst.toFixed(2)),
      net: Number(finalNet.toFixed(2)),
      payer_share: Number(payerShare.toFixed(2)),
      patient_share: Number(finalPatientShare.toFixed(2)),
      deposits_applied: Number(depositsToApply.toFixed(2)),
      deposit_balance: Number(depositBalance.toFixed(2)),
      paid: 0,
      balance: Number(balanceToCollect.toFixed(2)),
      refund_due: Number(refundDue.toFixed(2)),
    },
  };
}

/**
 * Creates a formal Bill, associates charges, and stamps numbering
 */
export async function createBillCore(
  hospitalId: string,
  input: CreateBillInput,
  actorId?: string,
) {
  const preview = await generateBillPreviewCore(
    hospitalId,
    input.encounterId,
    input.chargeIds,
    {
      additionalDiscount: input.discountTotal,
      couponDiscount: input.couponDiscount,
    },
  );

  const billNo = await getNextSequenceNumber(hospitalId, 'bill');

  return prisma.$transaction(async (tx) => {
    // 1. Create bill
    const bill = await tx.bill.create({
      data: {
        hospitalId,
        branchId: input.branchId ?? null,
        billNo,
        billType: input.billType,
        encounterId: input.encounterId,
        patientId: input.patientId,
        payer: input.payer ?? { type: 'cash' },
        totals: preview.totals,
        status: preview.totals.balance === 0 ? 'paid' : 'unpaid',
        counterId: input.counterId ?? null,
        ledgerId: input.ledgerId ?? null,
        locked: false,
        createdBy: actorId ?? null,
      },
    });

    // 2. Associate charges with bill
    await tx.charge.updateMany({
      where: { id: { in: input.chargeIds }, hospitalId },
      data: {
        billId: bill.id,
        status: 'billed',
      },
    });

    await audit({
      userId: actorId ?? 'system',
      hospitalId,
      action: 'hospital.bill.created',
      module: 'billing',
      entityId: bill.id,
      newValues: {
        billNo: bill.billNo,
        billType: bill.billType,
        net: preview.totals.net,
        balance: preview.totals.balance,
      },
    });

    return bill;
  });
}

/**
 * Retrieves a single bill with line items and payments
 */
export async function getBillByIdCore(hospitalId: string, id: string) {
  return prisma.bill.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      charges: true,
      payments: true,
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true, gender: true } },
      encounter: { select: { id: true, encounterNo: true, encounterType: true } },
    },
  });
}

/**
 * Lists bills with pagination and filters
 */
export async function listBillsCore(
  hospitalId: string,
  query: {
    billType?: string;
    status?: string;
    patientId?: string;
    counterId?: string;
    createdBy?: string;
    search?: string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  },
) {
  const page = query.page ?? 1;
  const limit = Math.min(query.limit ?? 20, 100);
  const skip = (page - 1) * limit;

  const where: any = { hospitalId };

  if (query.billType) where.billType = query.billType;
  if (query.status && query.status !== 'all') where.status = query.status;
  if (query.patientId) where.patientId = query.patientId;
  if (query.counterId) where.counterId = query.counterId;
  if (query.createdBy) where.createdBy = query.createdBy;

  if (query.fromDate || query.toDate) {
    where.createdAt = {};
    if (query.fromDate) where.createdAt.gte = new Date(query.fromDate);
    if (query.toDate) where.createdAt.lte = new Date(`${query.toDate}T23:59:59.999Z`);
  }

  if (query.search) {
    where.OR = [
      { billNo: { contains: query.search.trim(), mode: 'insensitive' } },
      { patient: { fullName: { contains: query.search.trim(), mode: 'insensitive' } } },
      { patient: { patientNo: { contains: query.search.trim(), mode: 'insensitive' } } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.bill.count({ where }),
    prisma.bill.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
        encounter: { select: { id: true, encounterNo: true, encounterType: true } },
      },
    }),
  ]);

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Locks a settled bill (Rule 14)
 */
export async function lockFinalBillCore(hospitalId: string, billId: string) {
  return prisma.bill.update({
    where: { id: billId, hospitalId },
    data: { locked: true },
  });
}

/**
 * Requests bill cancellation with approval gate
 */
export async function requestBillCancellationCore(
  hospitalId: string,
  billId: string,
  reason: string,
  actor: { sub: string; role: string; branchId?: string | null },
) {
  const bill = await prisma.bill.findFirstOrThrow({
    where: { id: billId, hospitalId },
  });

  const approval = await requestApproval(
    hospitalId,
    {
      approvalType: 'bill_cancellation',
      sourceType: 'bill',
      sourceId: bill.id,
      amount: Number((bill.totals as any)?.net ?? 0),
      reason,
      payload: { billNo: bill.billNo, billType: bill.billType },
    },
    actor,
  );

  await prisma.bill.update({
    where: { id: bill.id },
    data: {
      cancelApprovalId: approval.id,
      status: 'pending_approval',
    },
  });

  return { bill, approval };
}
