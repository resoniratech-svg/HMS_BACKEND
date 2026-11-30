import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { DecimalHelper } from '../common/decimalHelper';
import { isMonthClosed } from '../common/monthLockGuard';
import { DashboardQueryInput } from './dashboard.schemas';

export class DashboardService {
  static async getSummary(hospitalId: string, query: DashboardQueryInput) {
    const targetDate = query.date ? new Date(query.date) : new Date();
    const dateStr = targetDate.toISOString().slice(0, 10);

    // 1. Collections Today from collections_view
    const collectionsRows = await prisma.$queryRaw<any[]>`
      SELECT
        payment_id,
        payment_no,
        payment_type,
        amount,
        cash_amount,
        splits,
        business_date,
        bill_type
      FROM collections_view
      WHERE hospital_id = ${hospitalId}::uuid
        AND business_date = ${targetDate}::date
    `;

    let totalCollections = 0;
    const modeBreakdown: Record<string, number> = {
      cash: 0,
      card: 0,
      upi: 0,
      bank_transfer: 0,
      cheque: 0,
      other: 0,
    };

    const categoryBreakdown: Record<string, number> = {
      opd: 0,
      ipd: 0,
      pharmacy: 0,
      payer_receipt: 0,
      patient_due_receipt: 0,
      other: 0,
    };

    for (const r of collectionsRows) {
      const amt = Number(r.amount || 0);
      totalCollections += amt;

      // Mode breakdown from splits
      const splits = Array.isArray(r.splits) ? r.splits : [];
      if (splits.length > 0) {
        for (const s of splits) {
          const sAmt = Number(s.amount || 0);
          const method = String(s.method || 'other').toLowerCase();
          if (modeBreakdown[method] !== undefined) {
            modeBreakdown[method] += sAmt;
          } else {
            modeBreakdown.other += sAmt;
          }
        }
      } else {
        const cashAmt = Number(r.cash_amount || 0);
        if (cashAmt > 0) {
          modeBreakdown.cash += cashAmt;
          const rem = amt - cashAmt;
          if (rem > 0) modeBreakdown.other += rem;
        } else {
          modeBreakdown.other += amt;
        }
      }

      // Category breakdown
      const pType = r.payment_type || r.bill_type || 'other';
      if (pType.includes('opd')) categoryBreakdown.opd += amt;
      else if (pType.includes('ipd')) categoryBreakdown.ipd += amt;
      else if (pType.includes('pharm')) categoryBreakdown.pharmacy += amt;
      else if (pType === 'payer_receipt') categoryBreakdown.payer_receipt += amt;
      else if (pType === 'patient_due_receipt') categoryBreakdown.patient_due_receipt += amt;
      else categoryBreakdown.other += amt;
    }

    // 2. Main Cash Drawer Today
    const mainLedger = await prisma.cashLedger.findFirst({
      where: {
        hospitalId,
        ledgerType: 'main',
        businessDate: targetDate,
      },
    });

    const [entriesIn, entriesOut] = mainLedger
      ? await Promise.all([
          prisma.cashLedgerEntry.aggregate({
            where: { ledgerId: mainLedger.id, direction: 'in' },
            _sum: { amount: true },
          }),
          prisma.cashLedgerEntry.aggregate({
            where: { ledgerId: mainLedger.id, direction: 'out' },
            _sum: { amount: true },
          }),
        ])
      : [{ _sum: { amount: null } }, { _sum: { amount: null } }];

    const totalIn = Number(entriesIn._sum.amount || 0);
    const totalOut = Number(entriesOut._sum.amount || 0);

    // 3. Bill Verification KPI
    const [pendingBillsCount, flaggedBillsCount] = await Promise.all([
      prisma.bill.count({
        where: { hospitalId, verificationStatus: 'pending', status: { not: 'cancelled' } },
      }),
      prisma.bill.count({
        where: { hospitalId, verificationStatus: 'flagged', status: { not: 'cancelled' } },
      }),
    ]);

    // 4. Receivables Summary from receivables_view
    const receivablesRows = await prisma.$queryRaw<any[]>`
      SELECT
        outstanding_balance,
        bucket
      FROM receivables_view
      WHERE hospital_id = ${hospitalId}::uuid
    `;

    let totalReceivables = 0;
    const bucketBreakdown: Record<string, number> = {
      '0-30': 0,
      '31-60': 0,
      '61-90': 0,
      '90+': 0,
    };

    for (const r of receivablesRows) {
      const bal = Number(r.outstanding_balance || 0);
      totalReceivables += bal;
      const b = r.bucket || '0-30';
      if (bucketBreakdown[b] !== undefined) {
        bucketBreakdown[b] += bal;
      }
    }

    // 5. Payables Summary from payables_view
    const payablesRows = await prisma.$queryRaw<any[]>`
      SELECT
        balance_due
      FROM payables_view
      WHERE hospital_id = ${hospitalId}::uuid
    `;

    let totalPayables = 0;
    for (const p of payablesRows) {
      totalPayables += Number(p.balance_due || 0);
    }

    // 6. Actionable Alerts
    const [pendingApprovalsCount, unmatchedBankCount, awaitingPayerCount, isClosed, pendingCommissionQueriesCount] = await Promise.all([
      prisma.approval.count({
        where: {
          hospitalId,
          status: 'pending',
          approvalType: {
            in: ['payment_out', 'payer_write_off', 'write_off', 'refund', 'credit_discharge', 'cash_difference'],
          },
        },
      }),
      prisma.bankItem.count({
        where: { hospitalId, itemType: 'statement_line', status: 'unmatched' },
      }),
      prisma.payerCase.count({
        where: { hospitalId, status: { in: ['new', 'verified', 'preauth_submitted', 'query_raised'] } },
      }),
      isMonthClosed(hospitalId, targetDate),
      prisma.task.count({
        where: {
          hospitalId,
          taskType: 'commission_query',
          status: { in: ['pending', 'in_progress', 'open'] },
        },
      }),
    ]);

    return {
      date: dateStr,
      isMonthClosed: isClosed,
      collectionsToday: {
        total: DecimalHelper.toDecimal(totalCollections).toFixed(2),
        count: collectionsRows.length,
        byMode: {
          cash: DecimalHelper.toDecimal(modeBreakdown.cash).toFixed(2),
          card: DecimalHelper.toDecimal(modeBreakdown.card).toFixed(2),
          upi: DecimalHelper.toDecimal(modeBreakdown.upi).toFixed(2),
          bankTransfer: DecimalHelper.toDecimal(modeBreakdown.bank_transfer).toFixed(2),
          cheque: DecimalHelper.toDecimal(modeBreakdown.cheque).toFixed(2),
          other: DecimalHelper.toDecimal(modeBreakdown.other).toFixed(2),
        },
        byCategory: {
          opd: DecimalHelper.toDecimal(categoryBreakdown.opd).toFixed(2),
          ipd: DecimalHelper.toDecimal(categoryBreakdown.ipd).toFixed(2),
          pharmacy: DecimalHelper.toDecimal(categoryBreakdown.pharmacy).toFixed(2),
          payerReceipt: DecimalHelper.toDecimal(categoryBreakdown.payer_receipt).toFixed(2),
          patientDueReceipt: DecimalHelper.toDecimal(categoryBreakdown.patient_due_receipt).toFixed(2),
          other: DecimalHelper.toDecimal(categoryBreakdown.other).toFixed(2),
        },
      },
      mainCashDrawer: mainLedger
        ? {
            status: mainLedger.status,
            openingBalance: DecimalHelper.toDecimal(mainLedger.openingBalance).toFixed(2),
            totalIn: DecimalHelper.toDecimal(totalIn).toFixed(2),
            totalOut: DecimalHelper.toDecimal(totalOut).toFixed(2),
            expectedClosing: DecimalHelper.toDecimal(mainLedger.expectedClosing || 0).toFixed(2),
            actualClosing: mainLedger.countedClosing
              ? DecimalHelper.toDecimal(mainLedger.countedClosing).toFixed(2)
              : null,
          }
        : null,
      billVerification: {
        pendingAuditCount: pendingBillsCount,
        flaggedCount: flaggedBillsCount,
      },
      receivables: {
        totalOutstanding: DecimalHelper.toDecimal(totalReceivables).toFixed(2),
        count: receivablesRows.length,
        byBucket: {
          '0-30': DecimalHelper.toDecimal(bucketBreakdown['0-30']).toFixed(2),
          '31-60': DecimalHelper.toDecimal(bucketBreakdown['31-60']).toFixed(2),
          '61-90': DecimalHelper.toDecimal(bucketBreakdown['61-90']).toFixed(2),
          '90+': DecimalHelper.toDecimal(bucketBreakdown['90+']).toFixed(2),
        },
      },
      payables: {
        totalOutstanding: DecimalHelper.toDecimal(totalPayables).toFixed(2),
        count: payablesRows.length,
      },
      alerts: {
        pendingApprovalsCount,
        unmatchedBankItemsCount: unmatchedBankCount,
        awaitingPayerCasesCount: awaitingPayerCount,
        pendingCommissionQueriesCount,
      },
    };
  }
}
