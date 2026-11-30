import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { getNextSequenceNumber } from '../common/numbering';
import { lockFinalBillCore } from './bills.core';

export interface PaymentSplit {
  mode: 'cash' | 'card' | 'upi' | 'cheque' | 'bank_transfer';
  amount: number;
  reference?: string;
}

export interface RecordPaymentInput {
  paymentType: 'receipt' | 'deposit' | 'refund' | 'deposit_applied' | 'deposit_refund';
  encounterId?: string | null;
  patientId?: string | null;
  billId?: string | null;
  amount: number;
  splits: PaymentSplit[];
  counterId?: string | null;
  ledgerId?: string | null;
  approvalId?: string | null;
  remarks?: string | null;
}

/**
 * Records a payment (receipt, deposit, deposit applied, refund)
 * Enforces Rule 6: Mandatory open cash ledger for any cash transactions
 */
export async function recordPaymentCore(
  hospitalId: string,
  input: RecordPaymentInput,
  actorId: string,
) {
  const totalAmount = Number(input.amount);
  const cashAmount = input.splits
    .filter((s) => s.mode === 'cash')
    .reduce((sum, s) => sum + Number(s.amount), 0);

  // 1. Enforce Rule 6: Mandatory open ledger for cash
  if (cashAmount > 0) {
    if (!input.ledgerId) {
      throw Object.assign(
        new Error('A valid cash ledger ID is required for cash transactions (Rule 6)'),
        { status: 422, code: 'OPEN_CASH_LEDGER_REQUIRED' },
      );
    }

    const openLedger = await prisma.cashLedger.findFirst({
      where: {
        id: input.ledgerId,
        hospitalId,
        userId: actorId,
        status: 'open',
      },
    });

    if (!openLedger) {
      throw Object.assign(
        new Error('No active open cash ledger found for this user and counter (Rule 6)'),
        { status: 422, code: 'OPEN_CASH_LEDGER_REQUIRED' },
      );
    }
  }

  // 2. Determine sequence key
  let seqKey: 'receipt' | 'deposit' | 'refund' = 'receipt';
  if (input.paymentType === 'deposit') seqKey = 'deposit';
  else if (input.paymentType === 'refund' || input.paymentType === 'deposit_refund') seqKey = 'refund';

  const paymentNo = await getNextSequenceNumber(hospitalId, seqKey);

  return prisma.$transaction(async (tx) => {
    // 3. Create payment record
    const payment = await tx.payment.create({
      data: {
        hospitalId,
        paymentNo,
        paymentType: input.paymentType,
        encounterId: input.encounterId ?? null,
        patientId: input.patientId ?? null,
        billId: input.billId ?? null,
        amount: totalAmount,
        splits: input.splits as any,
        cashAmount,
        counterId: input.counterId ?? null,
        ledgerId: input.ledgerId ?? null,
        approvalId: input.approvalId ?? null,
        status: 'done',
        remarks: input.remarks ?? null,
        createdBy: actorId,
      },
    });

    // 4. If linked to a bill, update bill totals
    if (input.billId) {
      const bill = await tx.bill.findFirstOrThrow({
        where: { id: input.billId, hospitalId },
      });

      const currentTotals = (bill.totals as any) ?? {};
      const currentPaid = Number(currentTotals.paid ?? 0);
      const net = Number(currentTotals.net ?? 0);
      const newPaid = Number((currentPaid + totalAmount).toFixed(2));
      const newBalance = Math.max(0, Number((net - newPaid).toFixed(2)));

      const isFullyPaid = newBalance === 0;

      await tx.bill.update({
        where: { id: bill.id },
        data: {
          totals: {
            ...currentTotals,
            paid: newPaid,
            balance: newBalance,
          },
          status: isFullyPaid ? 'paid' : 'partially_paid',
          locked: isFullyPaid,
        },
      });
    }

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.payment.recorded',
      module: 'billing',
      entityId: payment.id,
      newValues: {
        paymentNo: payment.paymentNo,
        type: payment.paymentType,
        amount: payment.amount,
        cashAmount: payment.cashAmount,
        ledgerId: payment.ledgerId,
      },
    });

    return payment;
  });
}

/**
 * Retrieves a single payment receipt by ID
 */
export async function getPaymentByIdCore(hospitalId: string, id: string) {
  return prisma.payment.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
      bill: { select: { id: true, billNo: true, billType: true, totals: true } },
      counter: { select: { id: true, code: true, name: true } },
      ledger: { select: { id: true, ledgerNo: true, status: true } },
    },
  });
}

/**
 * Lists payments with filters and pagination
 */
export async function listPaymentsCore(
  hospitalId: string,
  query: {
    paymentType?: string;
    patientId?: string;
    encounterId?: string;
    billId?: string;
    ledgerId?: string;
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

  if (query.paymentType) where.paymentType = query.paymentType;
  if (query.patientId) where.patientId = query.patientId;
  if (query.encounterId) where.encounterId = query.encounterId;
  if (query.billId) where.billId = query.billId;
  if (query.ledgerId) where.ledgerId = query.ledgerId;

  if (query.fromDate || query.toDate) {
    where.createdAt = {};
    if (query.fromDate) where.createdAt.gte = new Date(query.fromDate);
    if (query.toDate) where.createdAt.lte = new Date(`${query.toDate}T23:59:59.999Z`);
  }

  const [total, items] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
        bill: { select: { id: true, billNo: true } },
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
