import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { DecimalHelper } from '../common/decimalHelper';
import { MonthChecklistInput, MonthLockInput, MonthHistoryInput } from './monthClose.schemas';

export class MonthCloseService {
  /**
   * Normalizes a month string (e.g. '2026-11' or '2026-11-05') to UTC range
   */
  private static parseMonthRange(monthStr: string): { firstDay: Date; lastDay: Date; monthDate: Date } {
    const parts = monthStr.split('-');
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10);

    if (isNaN(year) || isNaN(month) || month < 1 || month > 12) {
      throw Object.assign(new Error('Invalid month format. Expected YYYY-MM or YYYY-MM-DD'), {
        statusCode: 400,
        code: 'VALIDATION_ERROR',
      });
    }

    const firstDay = new Date(Date.UTC(year, month - 1, 1));
    const lastDay = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
    return { firstDay, lastDay, monthDate: firstDay };
  }

  /**
   * Computes the Pre-Month-Close Checklist & Audit Metrics
   */
  static async getChecklist(hospitalId: string, input: MonthChecklistInput) {
    const { firstDay, lastDay, monthDate } = this.parseMonthRange(input.month);

    // Check if month is already closed
    const alreadyClosed = await prisma.accountClose.findFirst({
      where: { hospitalId, month: monthDate },
      include: { user: { select: { name: true, email: true } } },
    });

    // 1. Unclosed Cash Ledgers
    const openLedgers = await prisma.cashLedger.findMany({
      where: {
        hospitalId,
        status: 'open',
        businessDate: { gte: firstDay, lte: lastDay },
      },
      select: { id: true, ledgerType: true, businessDate: true },
    });

    // 2. Unverified Bills
    const unverifiedBills = await prisma.bill.count({
      where: {
        hospitalId,
        verificationStatus: 'pending',
        status: { not: 'cancelled' },
        createdAt: { gte: firstDay, lte: lastDay },
      },
    });

    // 3. Unmatched Bank Items (statement lines)
    const unmatchedBankItems = await prisma.bankItem.count({
      where: {
        hospitalId,
        itemType: 'statement_line',
        status: 'unmatched',
        txnDate: { gte: firstDay, lte: lastDay },
      },
    });

    // 4. Pending Accounts Approvals
    const pendingApprovals = await prisma.approval.count({
      where: {
        hospitalId,
        status: 'pending',
        approvalType: {
          in: ['payment_out', 'payer_write_off', 'write_off', 'refund', 'credit_discharge', 'cash_difference'],
        },
        requestedAt: { gte: firstDay, lte: lastDay },
      },
    });

    // 5. Financial Snapshot for the month
    const [collectionsSum, disbursementsSum, tdsSum] = await Promise.all([
      // Collections
      prisma.payment.aggregate({
        where: {
          hospitalId,
          status: 'done',
          businessDate: { gte: firstDay, lte: lastDay },
        },
        _sum: { amount: true },
      }),
      // Disbursements
      prisma.paymentOut.aggregate({
        where: {
          hospitalId,
          status: 'paid',
          paidOn: { gte: firstDay, lte: lastDay },
        },
        _sum: { net: true, tdsAmount: true },
      }),
      // TDS Suffered
      prisma.payment.aggregate({
        where: {
          hospitalId,
          status: 'done',
          tdsAmount: { gt: 0 },
          businessDate: { gte: firstDay, lte: lastDay },
        },
        _sum: { tdsAmount: true },
      }),
    ]);

    const totalCollections = Number(collectionsSum._sum.amount || 0);
    const totalDisbursements = Number(disbursementsSum._sum.net || 0);
    const tdsDeducted = Number(disbursementsSum._sum.tdsAmount || 0);
    const tdsSuffered = Number(tdsSum._sum.tdsAmount || 0);

    const checklistItems = [
      {
        key: 'open_cash_ledgers',
        title: 'Daily Cash Drawers Closed',
        status: openLedgers.length === 0 ? 'pass' : 'fail',
        count: openLedgers.length,
        description:
          openLedgers.length === 0
            ? 'All daily cash counters and main cash ledger closed.'
            : `${openLedgers.length} cash ledger(s) remain open. Must be counted and closed before month lock.`,
        blocking: true,
      },
      {
        key: 'unverified_bills',
        title: 'Bill Verification',
        status: unverifiedBills === 0 ? 'pass' : 'warning',
        count: unverifiedBills,
        description:
          unverifiedBills === 0
            ? 'All patient and insurance bills have been audited/verified.'
            : `${unverifiedBills} bill(s) are pending billing executive verification.`,
        blocking: false,
      },
      {
        key: 'bank_reconciliation',
        title: 'Bank Statement Reconciliation',
        status: unmatchedBankItems === 0 ? 'pass' : 'warning',
        count: unmatchedBankItems,
        description:
          unmatchedBankItems === 0
            ? 'All bank statement lines are matched to ledger entries.'
            : `${unmatchedBankItems} statement transaction(s) are unmatched.`,
        blocking: false,
      },
      {
        key: 'pending_approvals',
        title: 'Pending Financial Approvals',
        status: pendingApprovals === 0 ? 'pass' : 'warning',
        count: pendingApprovals,
        description:
          pendingApprovals === 0
            ? 'Zero pending refund, write-off, or payment-out approvals.'
            : `${pendingApprovals} approval request(s) await decision.`,
        blocking: false,
      },
    ];

    const hasBlockingFailures = checklistItems.some((item) => item.blocking && item.status === 'fail');
    const canClose = !alreadyClosed && !hasBlockingFailures;

    return {
      month: input.month,
      monthDate: monthDate.toISOString().slice(0, 10),
      isClosed: Boolean(alreadyClosed),
      closedDetails: alreadyClosed
        ? {
            closedAt: alreadyClosed.closedAt,
            closedBy: alreadyClosed.user?.name || alreadyClosed.closedBy,
            summary: alreadyClosed.summary,
          }
        : null,
      canClose,
      checklist: checklistItems,
      financialSnapshot: {
        totalCollections: DecimalHelper.toDecimal(totalCollections).toFixed(2),
        totalDisbursements: DecimalHelper.toDecimal(totalDisbursements).toFixed(2),
        tdsDeducted: DecimalHelper.toDecimal(tdsDeducted).toFixed(2),
        tdsSuffered: DecimalHelper.toDecimal(tdsSuffered).toFixed(2),
        netCashFlow: DecimalHelper.toDecimal(totalCollections - totalDisbursements).toFixed(2),
      },
    };
  }

  /**
   * Locks the fiscal month and enforces immutability
   */
  static async lockMonth(hospitalId: string, input: MonthLockInput, actorId: string) {
    const { firstDay, monthDate } = this.parseMonthRange(input.month);

    // 1. Check if already closed
    const existing = await prisma.accountClose.findFirst({
      where: { hospitalId, month: monthDate },
    });

    if (existing) {
      throw Object.assign(new Error(`Financial month ${input.month} is already closed and locked.`), {
        statusCode: 409,
        code: 'MONTH_ALREADY_CLOSED',
      });
    }

    // 2. Run checklist
    const checklistResult = await this.getChecklist(hospitalId, { month: input.month });

    if (!checklistResult.canClose && !input.overrideWarnings) {
      throw Object.assign(
        new Error(
          'Cannot close month: Blocking checklist items must be satisfied (e.g. open cash ledgers must be closed).'
        ),
        {
          statusCode: 400,
          code: 'CHECKLIST_NOT_SATISFIED',
          checklist: checklistResult.checklist,
        }
      );
    }

    // 3. Create account_closes record
    const accountClose = await prisma.accountClose.create({
      data: {
        hospitalId,
        branchId: input.branchId || null,
        month: monthDate,
        checklist: checklistResult.checklist as any,
        summary: {
          ...checklistResult.financialSnapshot,
          notes: input.notes || null,
          lockedAt: new Date().toISOString(),
        } as any,
        closedBy: actorId,
        closedAt: new Date(),
      },
    });

    return {
      success: true,
      message: `Financial month ${input.month} has been successfully closed and locked.`,
      accountClose,
    };
  }

  /**
   * Retrieves close history
   */
  static async getHistory(hospitalId: string, query: MonthHistoryInput) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [closes, total] = await Promise.all([
      prisma.accountClose.findMany({
        where: { hospitalId },
        include: {
          user: { select: { id: true, name: true, email: true } },
          branch: { select: { id: true, name: true } },
        },
        orderBy: { month: 'desc' },
        skip,
        take: limit,
      }),
      prisma.accountClose.count({ where: { hospitalId } }),
    ]);

    return {
      history: closes.map((c) => ({
        id: c.id,
        month: c.month.toISOString().slice(0, 10),
        closedAt: c.closedAt,
        closedBy: c.user?.name || c.closedBy,
        branch: c.branch?.name || 'All Branches',
        summary: c.summary,
        checklist: c.checklist,
      })),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
