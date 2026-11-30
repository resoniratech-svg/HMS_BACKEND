import { prisma } from '../../../../db/prisma';
import {
  openLedgerCore,
  getCurrentUserLedgerCore,
  getLedgerLiveBalanceCore,
  closeLedgerCore,
  recordLedgerEntryCore,
  handoverLedgerCore,
  OpenLedgerInput,
  CloseLedgerInput,
} from '../../core/ledgers.core';

/**
 * Retrieves the currently active open ledger for a user and calculates live drawer summary
 */
export async function getCurrentUserLedger(hospitalId: string, userId: string, counterId?: string) {
  const ledger = await getCurrentUserLedgerCore(hospitalId, userId, counterId);
  if (!ledger) {
    return null;
  }

  const { liveSummary } = await getLedgerLiveBalanceCore(hospitalId, ledger.id);
  return {
    ledger,
    liveSummary,
  };
}

/**
 * Opens a new shift cash drawer ledger
 */
export async function openLedger(hospitalId: string, input: OpenLedgerInput, actorId: string) {
  return openLedgerCore(hospitalId, input, actorId);
}

/**
 * Closes the shift cash drawer with counted denominations and discrepancy checks (Rule 7)
 */
export async function closeLedger(
  hospitalId: string,
  ledgerId: string,
  input: CloseLedgerInput,
  actor: { sub: string; role: string; branchId?: string | null },
) {
  return closeLedgerCore(hospitalId, ledgerId, input, actor);
}

/**
 * Records petty cash expenditure entry against the open cash ledger
 */
export async function recordPettyCash(
  hospitalId: string,
  ledgerId: string,
  input: {
    amount: number;
    categoryCode?: string;
    reason: string;
    paidTo?: string | null;
    voucherNo?: string | null;
  },
  actorId: string,
) {
  return recordLedgerEntryCore(
    hospitalId,
    ledgerId,
    {
      entryType: 'expenditure',
      direction: 'out',
      amount: input.amount,
      categoryCode: input.categoryCode,
      reason: input.reason,
      paidTo: input.paidTo ?? undefined,
      attachment: input.voucherNo ? { voucherNo: input.voucherNo } : undefined,
    },
    actorId,
  );
}

/**
 * Records shift handover of collected cash to accounts / next shift
 */
export async function handoverLedger(
  hospitalId: string,
  ledgerId: string,
  input: { toAccounts: number; floatKept: number; nextLedgerId?: string | null },
  actorId: string,
) {
  return handoverLedgerCore(
    hospitalId,
    ledgerId,
    {
      toAccounts: input.toAccounts,
      floatKept: input.floatKept,
      nextLedgerId: input.nextLedgerId ?? undefined,
    },
    actorId,
  );
}

/**
 * Lists shift ledgers with filters
 */
export async function listLedgers(
  hospitalId: string,
  query: {
    counterId?: string;
    userId?: string;
    status?: string;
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

  if (query.counterId) where.counterId = query.counterId;
  if (query.userId) where.userId = query.userId;
  if (query.status && query.status !== 'all') where.status = query.status;

  if (query.fromDate || query.toDate) {
    where.openedAt = {};
    if (query.fromDate) where.openedAt.gte = new Date(`${query.fromDate}T00:00:00.000Z`);
    if (query.toDate) where.openedAt.lte = new Date(`${query.toDate}T23:59:59.999Z`);
  }

  const [total, items] = await Promise.all([
    prisma.cashLedger.count({ where }),
    prisma.cashLedger.findMany({
      where,
      skip,
      take: limit,
      orderBy: { openedAt: 'desc' },
      include: {
        counter: { select: { id: true, code: true, name: true } },
        user: { select: { id: true, name: true, employeeCode: true } },
      },
    }),
  ]);

  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    items,
  };
}

/**
 * Retrieves detailed shift ledger including payments, petty cash entries, and discrepancy audit
 */
export async function getLedgerDetails(hospitalId: string, ledgerId: string) {
  const ledger = await prisma.cashLedger.findFirstOrThrow({
    where: { id: ledgerId, hospitalId },
    include: {
      counter: { select: { id: true, code: true, name: true } },
      user: { select: { id: true, name: true, employeeCode: true } },
      entries: { orderBy: { createdAt: 'desc' } },
      differenceApproval: true,
      previousLedger: { select: { id: true, ledgerNo: true, shiftName: true } },
    },
  });

  const { liveSummary } = await getLedgerLiveBalanceCore(hospitalId, ledgerId);

  // Fetch recent payments in this ledger
  const payments = await prisma.payment.findMany({
    where: { hospitalId, ledgerId, status: 'done' },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      paymentNo: true,
      paymentType: true,
      amount: true,
      cashAmount: true,
      splits: true,
      createdAt: true,
      patient: { select: { id: true, patientNo: true, fullName: true } },
      bill: { select: { id: true, billNo: true } },
    },
  });

  return {
    ledger,
    liveSummary,
    payments,
  };
}

/**
 * Formats end-of-shift balance sheet data for printing (Module 6)
 */
export async function getLedgerPrintData(hospitalId: string, ledgerId: string) {
  const details = await getLedgerDetails(hospitalId, ledgerId);
  const hospital = await prisma.hospital.findUniqueOrThrow({
    where: { id: hospitalId },
    select: { name: true, phone: true, addressLine1: true, city: true, logoUrl: true },
  });

  return {
    hospitalName: hospital.name,
    hospitalPhone: hospital.phone,
    hospitalAddress: `${hospital.addressLine1}, ${hospital.city}`,
    logoUrl: hospital.logoUrl,
    ledgerNo: details.ledger.ledgerNo,
    shiftName: details.ledger.shiftName,
    counterName: details.ledger.counter?.name ?? 'Counter',
    counterCode: details.ledger.counter?.code ?? '',
    cashierName: details.ledger.user.name,
    cashierCode: details.ledger.user.employeeCode ?? '',
    openedAt: details.ledger.openedAt,
    closedAt: details.ledger.closedAt,
    status: details.ledger.status,
    openingBalance: Number(details.ledger.openingBalance),
    expectedClosing: details.ledger.expectedClosing ? Number(details.ledger.expectedClosing) : details.liveSummary.expectedClosing,
    countedClosing: details.ledger.countedClosing ? Number(details.ledger.countedClosing) : null,
    difference: details.ledger.difference ? Number(details.ledger.difference) : 0,
    differenceReason: details.ledger.differenceReason,
    openingDenominations: details.ledger.openingDenoms,
    closingDenominations: details.ledger.closingDenoms,
    liveSummary: details.liveSummary,
    pettyCashEntries: details.ledger.entries,
    paymentsCount: details.payments.length,
    printedAt: new Date().toISOString(),
  };
}

/**
 * Returns complete shift handover summary including cash and digital collections,
 * tokens processed, and bed movements during the shift window
 */
export async function getShiftHandoverSummary(hospitalId: string, ledgerId: string) {
  const details = await getLedgerDetails(hospitalId, ledgerId);
  const { ledger, liveSummary, payments } = details;

  const startTime = ledger.openedAt;
  const endTime = ledger.closedAt || new Date();

  // Mode-wise collection breakdown
  const collectionsByMode: Record<string, { collected: number; refunds: number; net: number; count: number }> = {
    cash: { collected: 0, refunds: 0, net: 0, count: 0 },
    upi: { collected: 0, refunds: 0, net: 0, count: 0 },
    card: { collected: 0, refunds: 0, net: 0, count: 0 },
    net_banking: { collected: 0, refunds: 0, net: 0, count: 0 },
    cheque: { collected: 0, refunds: 0, net: 0, count: 0 },
  };

  for (const p of payments) {
    const splits = (p.splits as any[]) || [];
    const isRefund = p.paymentType === 'refund';
    if (splits.length > 0) {
      for (const s of splits) {
        const mode = s.mode || 'cash';
        if (!collectionsByMode[mode]) {
          collectionsByMode[mode] = { collected: 0, refunds: 0, net: 0, count: 0 };
        }
        const amt = Number(s.amount || 0);
        collectionsByMode[mode].count += 1;
        if (isRefund) {
          collectionsByMode[mode].refunds += amt;
          collectionsByMode[mode].net -= amt;
        } else {
          collectionsByMode[mode].collected += amt;
          collectionsByMode[mode].net += amt;
        }
      }
    } else {
      const amt = Number(p.amount);
      const mode = Number(p.cashAmount) > 0 ? 'cash' : 'upi';
      if (!collectionsByMode[mode]) {
        collectionsByMode[mode] = { collected: 0, refunds: 0, net: 0, count: 0 };
      }
      collectionsByMode[mode].count += 1;
      if (isRefund) {
        collectionsByMode[mode].refunds += amt;
        collectionsByMode[mode].net -= amt;
      } else {
        collectionsByMode[mode].collected += amt;
        collectionsByMode[mode].net += amt;
      }
    }
  }

  // Token & encounter activity during this shift
  const [tokensIssued, admissionsCount, dischargesCount] = await Promise.all([
    prisma.encounter.count({
      where: {
        hospitalId,
        createdAt: { gte: startTime, lte: endTime },
        tokenNo: { not: null },
      },
    }),
    prisma.encounter.count({
      where: {
        hospitalId,
        encounterType: 'ipd',
        admittedAt: { gte: startTime, lte: endTime },
      },
    }),
    prisma.encounter.count({
      where: {
        hospitalId,
        encounterType: 'ipd',
        dischargedAt: { gte: startTime, lte: endTime },
      },
    }),
  ]);

  return {
    ledger: {
      id: ledger.id,
      ledgerNo: ledger.ledgerNo,
      shiftName: ledger.shiftName,
      status: ledger.status,
      openedAt: ledger.openedAt,
      closedAt: ledger.closedAt,
      counter: ledger.counter,
      user: ledger.user,
    },
    cashDrawer: {
      openingFloat: Number(ledger.openingBalance),
      cashCollected: collectionsByMode.cash.collected,
      cashRefunded: collectionsByMode.cash.refunds,
      pettyCashExpended: liveSummary.pettyExpenditures,
      netExpectedCash: liveSummary.expectedClosing,
      countedClosing: ledger.countedClosing ? Number(ledger.countedClosing) : null,
      difference: ledger.difference ? Number(ledger.difference) : 0,
      differenceReason: ledger.differenceReason,
    },
    collectionsByMode,
    totalCollectionsAllModes: Object.values(collectionsByMode).reduce((sum, m) => sum + m.collected, 0),
    totalRefundsAllModes: Object.values(collectionsByMode).reduce((sum, m) => sum + m.refunds, 0),
    shiftActivity: {
      tokensIssued,
      admissionsCount,
      dischargesCount,
      totalPaymentsProcessed: payments.length,
    },
    generatedAt: new Date().toISOString(),
  };
}

