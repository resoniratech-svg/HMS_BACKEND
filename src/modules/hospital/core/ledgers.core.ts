import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { getNextSequenceNumber } from '../common/numbering';
import { requestApproval } from '../approvals/approvals.service';

export interface OpenLedgerInput {
  counterId: string;
  shiftName: string;
  openingBalance: number;
  openingDenoms?: Record<string, number>;
  openingReceivedFrom?: string | null;
  openingDifference?: number;
}

export interface CloseLedgerInput {
  countedClosing: number;
  closingDenoms: Record<string, number>;
  differenceReason?: string | null;
}

/**
 * Opens a counter cash drawer shift ledger (Rule 6, 7)
 * Enforces one open ledger per user per counter
 */
export async function openLedgerCore(
  hospitalId: string,
  input: OpenLedgerInput,
  actorId: string,
) {
  // 1. Check if user already has an open ledger on this counter
  const existing = await prisma.cashLedger.findFirst({
    where: {
      hospitalId,
      userId: actorId,
      counterId: input.counterId,
      status: 'open',
    },
  });

  if (existing) {
    throw Object.assign(
      new Error(`User already has an open cash ledger (${existing.ledgerNo}) on this counter`),
      { status: 409, code: 'LEDGER_ALREADY_OPEN' },
    );
  }

  const ledgerNo = await getNextSequenceNumber(hospitalId, 'ledger');

  const isUuid = Boolean(
    input.openingReceivedFrom &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.openingReceivedFrom)
  );
  const openingReceivedFrom = isUuid ? input.openingReceivedFrom : null;
  const openingDenoms = {
    ...(input.openingDenoms ?? {}),
    ...(!isUuid && input.openingReceivedFrom ? { _receivedFrom: input.openingReceivedFrom } : {}),
  };

  const ledger = await prisma.cashLedger.create({
    data: {
      hospitalId,
      ledgerNo,
      ledgerType: 'counter',
      counterId: input.counterId,
      userId: actorId,
      shiftName: input.shiftName,
      openedAt: new Date(),
      openingBalance: Number(input.openingBalance),
      openingDenoms,
      openingReceivedFrom,
      openingDifference: Number(input.openingDifference ?? 0),
      status: 'open',
    },
    include: {
      counter: { select: { id: true, code: true, name: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.ledger.opened',
    module: 'billing',
    entityId: ledger.id,
    newValues: {
      ledgerNo: ledger.ledgerNo,
      shift: ledger.shiftName,
      openingBalance: Number(ledger.openingBalance),
    },
  });

  return ledger;
}

/**
 * Retrieves the currently active open ledger for a user and optional counter
 */
export async function getCurrentUserLedgerCore(
  hospitalId: string,
  userId: string,
  counterId?: string,
) {
  const where: any = {
    hospitalId,
    userId,
    status: 'open',
  };
  if (counterId) where.counterId = counterId;

  return prisma.cashLedger.findFirst({
    where,
    include: {
      counter: { select: { id: true, code: true, name: true } },
    },
  });
}

/**
 * Calculates live balance, collections, refunds, and non-cash totals for a ledger
 */
export async function getLedgerLiveBalanceCore(hospitalId: string, ledgerId: string) {
  const ledger = await prisma.cashLedger.findFirstOrThrow({
    where: { id: ledgerId, hospitalId },
    include: { counter: true },
  });

  // Fetch payments processed in this ledger
  const payments = await prisma.payment.findMany({
    where: { hospitalId, ledgerId, status: 'done' },
  });

  let cashReceipts = 0;
  let cashDeposits = 0;
  let cashRefunds = 0;
  let cardTotal = 0;
  let upiTotal = 0;
  let chequeTotal = 0;
  let bankTransferTotal = 0;

  for (const p of payments) {
    const cash = Number(p.cashAmount);
    if (p.paymentType === 'receipt') cashReceipts += cash;
    else if (p.paymentType === 'deposit') cashDeposits += cash;
    else if (p.paymentType === 'refund' || p.paymentType === 'deposit_refund') cashRefunds += cash;

    const splits = (p.splits as any[]) ?? [];
    for (const s of splits) {
      const amt = Number(s.amount ?? 0);
      if (s.mode === 'card') cardTotal += amt;
      else if (s.mode === 'upi') upiTotal += amt;
      else if (s.mode === 'cheque') chequeTotal += amt;
      else if (s.mode === 'bank_transfer') bankTransferTotal += amt;
    }
  }

  // Fetch petty cash expenditures and entries
  const entries = await prisma.cashLedgerEntry.findMany({
    where: { hospitalId, ledgerId, status: 'counted' },
  });

  let countedExpenditures = 0;
  let floatIn = 0;
  let floatOut = 0;

  for (const e of entries) {
    const amt = Number(e.amount);
    if (e.entryType === 'expenditure') countedExpenditures += amt;
    else if (e.entryType === 'float_in') floatIn += amt;
    else if (e.entryType === 'float_out') floatOut += amt;
  }

  const opening = Number(ledger.openingBalance);
  const expectedClosing = Number(
    (opening + cashReceipts + cashDeposits - cashRefunds - countedExpenditures + floatIn - floatOut).toFixed(2),
  );

  return {
    ledger,
    liveSummary: {
      openingBalance: opening,
      cashReceipts: Number(cashReceipts.toFixed(2)),
      cashDeposits: Number(cashDeposits.toFixed(2)),
      cashRefunds: Number(cashRefunds.toFixed(2)),
      pettyExpenditures: Number(countedExpenditures.toFixed(2)),
      floatIn: Number(floatIn.toFixed(2)),
      floatOut: Number(floatOut.toFixed(2)),
      expectedClosing,
      nonCash: {
        card: Number(cardTotal.toFixed(2)),
        upi: Number(upiTotal.toFixed(2)),
        cheque: Number(chequeTotal.toFixed(2)),
        bankTransfer: Number(bankTransferTotal.toFixed(2)),
      },
    },
  };
}

/**
 * Records petty cash expenditure or float adjustment in the ledger
 */
export async function recordLedgerEntryCore(
  hospitalId: string,
  ledgerId: string,
  input: {
    entryType: 'expenditure' | 'adjustment' | 'float_in' | 'float_out' | 'bank_deposit' | 'other_receipt';
    categoryCode?: string;
    amount: number;
    direction: 'in' | 'out';
    reason: string;
    paidTo?: string;
    attachment?: Record<string, any>;
  },
  actorId: string,
) {
  const ledger = await prisma.cashLedger.findFirstOrThrow({
    where: { id: ledgerId, hospitalId, status: 'open' },
  });

  const entry = await prisma.cashLedgerEntry.create({
    data: {
      hospitalId,
      ledgerId: ledger.id,
      entryType: input.entryType,
      categoryCode: input.categoryCode ?? null,
      amount: Number(input.amount),
      direction: input.direction,
      reason: input.reason,
      paidTo: input.paidTo ?? null,
      attachment: input.attachment ?? undefined,
      status: 'counted',
      createdBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.ledger.entry_recorded',
    module: 'billing',
    entityId: entry.id,
    newValues: {
      entryType: entry.entryType,
      amount: Number(entry.amount),
      direction: entry.direction,
      reason: entry.reason,
    },
  });

  return entry;
}

/**
 * Closes the shift cash ledger, compares counted with expected, and checks discrepancy limits (Rule 7)
 */
export async function closeLedgerCore(
  hospitalId: string,
  ledgerId: string,
  input: CloseLedgerInput,
  actor: { sub: string; role: string; branchId?: string | null },
) {
  const { liveSummary } = await getLedgerLiveBalanceCore(hospitalId, ledgerId);
  const expectedClosing = liveSummary.expectedClosing;
  const countedClosing = Number(input.countedClosing);
  const difference = Number((countedClosing - expectedClosing).toFixed(2));

  let differenceApprovalId: string | null = null;

  // If discrepancy exceeds allowed amount (e.g. > 100 INR), create approval request
  const allowedDifference = 50; // configured threshold
  if (Math.abs(difference) > allowedDifference) {
    const approval = await requestApproval(
      hospitalId,
      {
        approvalType: 'cash_difference',
        sourceType: 'cash_ledger',
        sourceId: ledgerId,
        amount: Math.abs(difference),
        reason: input.differenceReason ?? `Cash discrepancy of ₹${difference} on shift close`,
        payload: {
          expectedClosing,
          countedClosing,
          difference,
        },
      },
      actor,
    );
    differenceApprovalId = approval.id;
  }

  const updatedLedger = await prisma.cashLedger.update({
    where: { id: ledgerId },
    data: {
      closedAt: new Date(),
      expectedClosing,
      countedClosing,
      closingDenoms: input.closingDenoms,
      difference,
      differenceReason: input.differenceReason ?? null,
      differenceApprovalId,
      nonCashSummary: liveSummary.nonCash,
      status: 'closed',
    },
  });

  await audit({
    userId: actor.sub,
    hospitalId,
    action: 'hospital.ledger.closed',
    module: 'billing',
    entityId: ledgerId,
    newValues: {
      expectedClosing,
      countedClosing,
      difference,
      differenceApprovalId,
    },
  });

  return updatedLedger;
}

/**
 * Hands over shift cash ledger to Accounts or next cashier
 */
export async function handoverLedgerCore(
  hospitalId: string,
  ledgerId: string,
  data: { toAccounts: number; floatKept: number; nextLedgerId?: string },
  actorId: string,
) {
  const ledger = await prisma.cashLedger.findFirstOrThrow({
    where: { id: ledgerId, hospitalId, status: 'closed' },
  });

  const updated = await prisma.cashLedger.update({
    where: { id: ledger.id },
    data: {
      status: 'handed_over',
      handover: {
        to_accounts: Number(data.toAccounts),
        float_kept: Number(data.floatKept),
        next_ledger_id: data.nextLedgerId ?? null,
        handed_over_by: actorId,
        handed_over_at: new Date().toISOString(),
      },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.ledger.handed_over',
    module: 'billing',
    entityId: ledgerId,
    newValues: { handover: updated.handover },
  });

  return updated;
}
