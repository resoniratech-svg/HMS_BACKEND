import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { DecimalHelper } from '../common/decimalHelper';
import {
  StatementUploadInput,
  AutoMatchInput,
  ManualMatchInput,
  ListBankItemsInput,
  ReconciliationSummaryInput,
} from './bank.schemas';

export class BankService {
  /**
   * Retrieves configured bank accounts from hospital_settings.accounts.bankAccounts
   */
  static async getBankAccounts(hospitalId: string) {
    const setting = await prisma.hospitalSetting.findFirst({
      where: { hospitalId, section: 'accounts' },
    });

    const accounts = (setting?.value as any)?.bankAccounts;
    if (Array.isArray(accounts) && accounts.length > 0) {
      return accounts;
    }

    // Default institutional bank accounts
    return [
      {
        code: 'HDFC_MAIN',
        bank: 'HDFC Bank Ltd',
        branch: 'Main Branch',
        accountNoMasked: 'XXXX-XXXX-4567',
        ifsc: 'HDFC0001234',
        type: 'current',
      },
      {
        code: 'SBI_COLLECTION',
        bank: 'State Bank of India',
        branch: 'Commercial Branch',
        accountNoMasked: 'XXXX-XXXX-8901',
        ifsc: 'SBIN0004567',
        type: 'collection',
      },
    ];
  }

  /**
   * Parses CSV string lines into structured rows
   */
  private static parseCsvLines(csv: string): Array<{
    date: string;
    description: string;
    reference?: string;
    debit: number;
    credit: number;
  }> {
    const lines = csv
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) return [];

    const header = lines[0].toLowerCase().split(',').map((h) => h.trim());
    const dateIdx = header.findIndex((h) => h.includes('date'));
    const descIdx = header.findIndex((h) => h.includes('desc') || h.includes('narr') || h.includes('particular'));
    const refIdx = header.findIndex((h) => h.includes('ref') || h.includes('chq') || h.includes('cheque') || h.includes('utr'));
    const debitIdx = header.findIndex((h) => h.includes('debit') || h.includes('withdrawal') || h === 'dr');
    const creditIdx = header.findIndex((h) => h.includes('credit') || h.includes('deposit') || h === 'cr');
    const amountIdx = header.findIndex((h) => h.includes('amount'));

    const rows: Array<{
      date: string;
      description: string;
      reference?: string;
      debit: number;
      credit: number;
    }> = [];

    for (let i = 1; i < lines.length; i++) {
      const parts = lines[i].split(',').map((p) => p.trim());
      if (parts.length <= 1) continue;

      const dateStr = dateIdx >= 0 ? parts[dateIdx] : new Date().toISOString().slice(0, 10);
      const desc = descIdx >= 0 ? parts[descIdx] : '';
      const ref = refIdx >= 0 && parts[refIdx] ? parts[refIdx] : undefined;

      let debit = 0;
      let credit = 0;

      if (debitIdx >= 0 && parts[debitIdx]) {
        debit = Math.abs(parseFloat(parts[debitIdx]) || 0);
      }
      if (creditIdx >= 0 && parts[creditIdx]) {
        credit = Math.abs(parseFloat(parts[creditIdx]) || 0);
      }
      if (debit === 0 && credit === 0 && amountIdx >= 0 && parts[amountIdx]) {
        const val = parseFloat(parts[amountIdx]) || 0;
        if (val < 0) debit = Math.abs(val);
        else credit = val;
      }

      rows.push({
        date: dateStr,
        description: desc,
        reference: ref,
        debit,
        credit,
      });
    }

    return rows;
  }

  /**
   * Imports statement lines from raw CSV string or pre-parsed rows
   */
  static async importStatement(hospitalId: string, input: StatementUploadInput, actorId?: string) {
    const batchNo = input.importBatch || `STMT-${Date.now()}`;
    let rowsToInsert: Array<{
      date: string;
      description: string;
      reference?: string;
      debit: number;
      credit: number;
      amount?: number;
      charges?: number;
    }> = [];

    if (Array.isArray(input.rows) && input.rows.length > 0) {
      rowsToInsert = input.rows;
    } else if (input.rawContent) {
      rowsToInsert = this.parseCsvLines(input.rawContent);
    }

    if (rowsToInsert.length === 0) {
      return {
        batchNo,
        importedCount: 0,
        items: [],
      };
    }

    const createdItems = await prisma.$transaction(async (tx) => {
      const records = [];
      for (const row of rowsToInsert) {
        let netAmount: number;
        if (row.amount !== undefined) {
          netAmount = row.amount;
        } else if (row.credit > 0) {
          netAmount = row.credit;
        } else {
          netAmount = -row.debit;
        }

        const parsedDate = new Date(row.date);
        const validDate = isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

        const item = await tx.bankItem.create({
          data: {
            hospitalId,
            bankAccountCode: input.bankAccountCode,
            itemType: 'statement_line',
            txnDate: validDate,
            amount: new Prisma.Decimal(netAmount),
            charges: new Prisma.Decimal(row.charges || 0),
            reference: row.reference || null,
            description: row.description || null,
            status: 'unmatched',
            links: [],
            importBatch: batchNo,
            createdBy: actorId || null,
          },
        });
        records.push(item);
      }
      return records;
    });

    return {
      batchNo,
      importedCount: createdItems.length,
      items: createdItems,
    };
  }

  /**
   * Automated rule-based reconciliation engine
   */
  static async autoMatch(hospitalId: string, input: AutoMatchInput) {
    const toleranceDays = input.toleranceDays ?? 3;
    const mdrTolerancePct = input.mdrTolerancePct ?? 3.0;

    const whereClause: Prisma.BankItemWhereInput = {
      hospitalId,
      itemType: 'statement_line',
      status: 'unmatched',
    };

    if (input.bankAccountCode) {
      whereClause.bankAccountCode = input.bankAccountCode;
    }

    if (input.fromDate || input.toDate) {
      whereClause.txnDate = {};
      if (input.fromDate) whereClause.txnDate.gte = new Date(input.fromDate);
      if (input.toDate) whereClause.txnDate.lte = new Date(input.toDate);
    }

    const unmatchedLines = await prisma.bankItem.findMany({
      where: whereClause,
      orderBy: { txnDate: 'asc' },
    });

    let matchedCount = 0;

    for (const line of unmatchedLines) {
      const lineAmount = Number(line.amount);
      const lineDate = new Date(line.txnDate).getTime();
      const lineRef = line.reference?.trim().toLowerCase();
      const lineDesc = line.description?.toLowerCase() || '';

      if (lineAmount > 0) {
        // INCOMING MONEY (CREDIT)

        // 1. Try matching with Expected / Deposited BankItem
        const candidateBankItems = await prisma.bankItem.findMany({
          where: {
            hospitalId,
            itemType: { not: 'statement_line' },
            status: { in: ['expected', 'deposited'] },
            amount: { gt: 0 },
          },
        });

        let matched = false;
        for (const candidate of candidateBankItems) {
          const candAmount = Number(candidate.amount);
          const candDate = new Date(candidate.txnDate).getTime();
          const dayDiff = Math.abs(lineDate - candDate) / (1000 * 3600 * 24);

          // Exact reference match or amount match within tolerance
          const candRef = candidate.reference?.trim().toLowerCase();
          const refMatch = candRef && lineRef && (candRef.includes(lineRef) || lineRef.includes(candRef) || lineDesc.includes(candRef));
          const amountMatch = Math.abs(candAmount - lineAmount) < 0.01;

          // MDR check for Card / UPI
          const mdrExpected = ['card_settlement', 'upi_settlement'].includes(candidate.itemType);
          const mdrDiff = candAmount - lineAmount;
          const mdrPct = candAmount > 0 ? (mdrDiff / candAmount) * 100 : 0;
          const mdrMatch = mdrExpected && mdrDiff >= 0 && mdrPct <= mdrTolerancePct;

          if (dayDiff <= toleranceDays && (refMatch || amountMatch || mdrMatch)) {
            // Match found!
            await prisma.$transaction([
              prisma.bankItem.update({
                where: { id: line.id },
                data: {
                  status: 'matched',
                  charges: mdrMatch ? new Prisma.Decimal(mdrDiff) : line.charges,
                  links: [{ entity: 'bank_item', id: candidate.id, matchedAt: new Date().toISOString(), rule: refMatch ? 'reference' : mdrMatch ? 'mdr_tolerance' : 'amount_date' }],
                },
              }),
              prisma.bankItem.update({
                where: { id: candidate.id },
                data: {
                  status: 'matched',
                  links: [{ entity: 'statement_line', id: line.id, matchedAt: new Date().toISOString() }],
                },
              }),
            ]);
            matched = true;
            matchedCount++;
            break;
          }
        }
        if (matched) continue;

        // 2. Try matching with unlinked Payments
        const candidatePayments = await prisma.payment.findMany({
          where: {
            hospitalId,
            status: 'done',
            bankItemId: null,
            amount: { gt: 0 },
          },
          take: 50,
        });

        for (const pay of candidatePayments) {
          const payAmount = Number(pay.amount);
          const payDate = new Date(pay.businessDate).getTime();
          const dayDiff = Math.abs(lineDate - payDate) / (1000 * 3600 * 24);
          const payRef = (pay.paymentNo || '').toLowerCase();
          const refMatch = payRef && (lineDesc.includes(payRef) || (lineRef && lineRef.includes(payRef)));
          const amountMatch = Math.abs(payAmount - lineAmount) < 0.01;

          if (dayDiff <= toleranceDays && (refMatch || amountMatch)) {
            await prisma.$transaction([
              prisma.bankItem.update({
                where: { id: line.id },
                data: {
                  status: 'matched',
                  links: [{ entity: 'payment', id: pay.id, matchedAt: new Date().toISOString(), rule: refMatch ? 'ref_match' : 'exact_amount' }],
                },
              }),
              prisma.payment.update({
                where: { id: pay.id },
                data: { bankItemId: line.id },
              }),
            ]);
            matched = true;
            matchedCount++;
            break;
          }
        }
        if (matched) continue;

        // 3. Try matching with Cash Ledger Bank Deposits
        const candidateCashDeposits = await prisma.cashLedgerEntry.findMany({
          where: {
            hospitalId,
            entryType: 'bank_deposit',
            bankItemId: null,
          },
          take: 20,
        });

        for (const entry of candidateCashDeposits) {
          const entryAmount = Number(entry.amount);
          const entryDate = new Date(entry.createdAt).getTime();
          const dayDiff = Math.abs(lineDate - entryDate) / (1000 * 3600 * 24);
          const amountMatch = Math.abs(entryAmount - lineAmount) < 0.01;

          if (dayDiff <= toleranceDays && amountMatch) {
            await prisma.$transaction([
              prisma.bankItem.update({
                where: { id: line.id },
                data: {
                  status: 'matched',
                  links: [{ entity: 'cash_ledger_entry', id: entry.id, matchedAt: new Date().toISOString(), rule: 'cash_deposit_amount' }],
                },
              }),
              prisma.cashLedgerEntry.update({
                where: { id: entry.id },
                data: { bankItemId: line.id },
              }),
            ]);
            matched = true;
            matchedCount++;
            break;
          }
        }
      } else {
        // OUTGOING MONEY (DEBIT)
        const absAmount = Math.abs(lineAmount);

        // Match with payments_out where status = 'paid'
        const candidatePaymentsOut = await prisma.paymentOut.findMany({
          where: {
            hospitalId,
            status: 'paid',
            net: new Prisma.Decimal(absAmount),
          },
          take: 20,
        });

        for (const po of candidatePaymentsOut) {
          const poDate = new Date(po.paidOn || po.createdAt).getTime();
          const dayDiff = Math.abs(lineDate - poDate) / (1000 * 3600 * 24);
          const refMatch = po.reference && (lineDesc.includes(po.reference.toLowerCase()) || (lineRef && lineRef.includes(po.reference.toLowerCase())));

          if (dayDiff <= toleranceDays || refMatch) {
            await prisma.bankItem.update({
              where: { id: line.id },
              data: {
                status: 'matched',
                links: [{ entity: 'payment_out', id: po.id, matchedAt: new Date().toISOString(), rule: refMatch ? 'reference_match' : 'amount_date' }],
              },
            });
            matchedCount++;
            break;
          }
        }
      }
    }

    return {
      processedCount: unmatchedLines.length,
      matchedCount,
    };
  }

  /**
   * Manual link between a statement line and an HMS system transaction
   */
  static async manualMatch(
    hospitalId: string,
    statementItemId: string,
    input: {
      targetEntity: 'payment' | 'payment_out' | 'cash_ledger_entry' | 'bank_item';
      targetId: string;
      charges?: number;
      notes?: string;
    }
  ) {
    const statementItem = await prisma.bankItem.findFirst({
      where: { id: statementItemId, hospitalId },
    });

    if (!statementItem) {
      throw Object.assign(new Error('Bank statement line not found'), {
        statusCode: 404,
        code: 'NOT_FOUND',
      });
    }

    const charges = new Prisma.Decimal(input.charges || 0);

    const existingLinks = (statementItem.links as any[]) || [];
    const updatedLinks = [
      ...existingLinks,
      {
        entity: input.targetEntity,
        id: input.targetId,
        matchedAt: new Date().toISOString(),
        notes: input.notes,
        manual: true,
      },
    ];

    if (input.targetEntity === 'payment') {
      const payment = await prisma.payment.findFirst({
        where: { id: input.targetId, hospitalId },
      });
      if (!payment) {
        throw Object.assign(new Error('Target payment not found'), { statusCode: 404, code: 'NOT_FOUND' });
      }

      await prisma.$transaction([
        prisma.bankItem.update({
          where: { id: statementItemId },
          data: { status: 'matched', charges, links: updatedLinks },
        }),
        prisma.payment.update({
          where: { id: input.targetId },
          data: { bankItemId: statementItemId },
        }),
      ]);
    } else if (input.targetEntity === 'cash_ledger_entry') {
      const cashEntry = await prisma.cashLedgerEntry.findFirst({
        where: { id: input.targetId, hospitalId },
      });
      if (!cashEntry) {
        throw Object.assign(new Error('Target cash ledger entry not found'), { statusCode: 404, code: 'NOT_FOUND' });
      }

      await prisma.$transaction([
        prisma.bankItem.update({
          where: { id: statementItemId },
          data: { status: 'matched', charges, links: updatedLinks },
        }),
        prisma.cashLedgerEntry.update({
          where: { id: input.targetId },
          data: { bankItemId: statementItemId },
        }),
      ]);
    } else if (input.targetEntity === 'payment_out') {
      const paymentOut = await prisma.paymentOut.findFirst({
        where: { id: input.targetId, hospitalId },
      });
      if (!paymentOut) {
        throw Object.assign(new Error('Target payment_out not found'), { statusCode: 404, code: 'NOT_FOUND' });
      }

      await prisma.bankItem.update({
        where: { id: statementItemId },
        data: { status: 'matched', charges, links: updatedLinks },
      });
    } else if (input.targetEntity === 'bank_item') {
      const targetItem = await prisma.bankItem.findFirst({
        where: { id: input.targetId, hospitalId },
      });
      if (!targetItem) {
        throw Object.assign(new Error('Target bank item not found'), { statusCode: 404, code: 'NOT_FOUND' });
      }

      await prisma.$transaction([
        prisma.bankItem.update({
          where: { id: statementItemId },
          data: { status: 'matched', charges, links: updatedLinks },
        }),
        prisma.bankItem.update({
          where: { id: input.targetId },
          data: {
            status: 'matched',
            links: [
              ...(((targetItem.links as any[]) || [])),
              { entity: 'statement_line', id: statementItemId, matchedAt: new Date().toISOString() },
            ],
          },
        }),
      ]);
    }

    return {
      success: true,
      statementItemId,
      targetEntity: input.targetEntity,
      targetId: input.targetId,
      status: 'matched',
    };
  }

  /**
   * Reverts matching on a statement line
   */
  static async unmatch(hospitalId: string, statementItemId: string) {
    const item = await prisma.bankItem.findFirst({
      where: { id: statementItemId, hospitalId },
    });

    if (!item) {
      throw Object.assign(new Error('Bank statement line not found'), { statusCode: 404, code: 'NOT_FOUND' });
    }

    const links = (item.links as any[]) || [];

    await prisma.$transaction(async (tx) => {
      for (const link of links) {
        if (link.entity === 'payment') {
          await tx.payment.updateMany({
            where: { id: link.id, bankItemId: statementItemId },
            data: { bankItemId: null },
          });
        } else if (link.entity === 'cash_ledger_entry') {
          await tx.cashLedgerEntry.updateMany({
            where: { id: link.id, bankItemId: statementItemId },
            data: { bankItemId: null },
          });
        } else if (link.entity === 'bank_item') {
          await tx.bankItem.update({
            where: { id: link.id },
            data: { status: 'expected' },
          });
        }
      }

      await tx.bankItem.update({
        where: { id: statementItemId },
        data: {
          status: 'unmatched',
          links: [],
        },
      });
    });

    return { success: true, statementItemId, status: 'unmatched' };
  }

  /**
   * Lists bank items with filters and pagination
   */
  static async listBankItems(hospitalId: string, query: ListBankItemsInput) {
    const where: Prisma.BankItemWhereInput = { hospitalId };

    if (query.bankAccountCode) where.bankAccountCode = query.bankAccountCode;
    if (query.status) where.status = query.status;
    if (query.itemType) where.itemType = query.itemType;
    if (query.fromDate || query.toDate) {
      where.txnDate = {};
      if (query.fromDate) where.txnDate.gte = new Date(query.fromDate);
      if (query.toDate) where.txnDate.lte = new Date(query.toDate);
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      prisma.bankItem.findMany({
        where,
        orderBy: [{ txnDate: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      prisma.bankItem.count({ where }),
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
   * Computes bank reconciliation summary
   */
  static async getReconciliationSummary(hospitalId: string, query: ReconciliationSummaryInput) {
    const asOfDate = query.asOfDate ? new Date(query.asOfDate) : new Date();

    // 1. Statement balance: sum of statement lines for this account up to asOfDate
    const statementSumResult = await prisma.bankItem.aggregate({
      where: {
        hospitalId,
        bankAccountCode: query.bankAccountCode,
        itemType: 'statement_line',
        txnDate: { lte: asOfDate },
      },
      _sum: { amount: true },
    });
    const statementBalance = Number(statementSumResult._sum.amount || 0);

    // 2. Unreconciled deposits (in system, not matched to statement)
    const unreconciledExpectedSum = await prisma.bankItem.aggregate({
      where: {
        hospitalId,
        bankAccountCode: query.bankAccountCode,
        itemType: { not: 'statement_line' },
        status: { in: ['expected', 'deposited'] },
        amount: { gt: 0 },
        txnDate: { lte: asOfDate },
      },
      _sum: { amount: true },
    });
    const unreconciledDeposits = Number(unreconciledExpectedSum._sum.amount || 0);

    // 3. Unreconciled withdrawals (payments out paid via bank but not yet matched to statement)
    const unreconciledWithdrawalsSum = await prisma.bankItem.aggregate({
      where: {
        hospitalId,
        bankAccountCode: query.bankAccountCode,
        itemType: { not: 'statement_line' },
        status: { in: ['expected', 'deposited'] },
        amount: { lt: 0 },
        txnDate: { lte: asOfDate },
      },
      _sum: { amount: true },
    });
    const unreconciledWithdrawals = Math.abs(Number(unreconciledWithdrawalsSum._sum.amount || 0));

    // 4. Counts
    const [matchedCount, unmatchedCount] = await Promise.all([
      prisma.bankItem.count({
        where: {
          hospitalId,
          bankAccountCode: query.bankAccountCode,
          itemType: 'statement_line',
          status: 'matched',
          txnDate: { lte: asOfDate },
        },
      }),
      prisma.bankItem.count({
        where: {
          hospitalId,
          bankAccountCode: query.bankAccountCode,
          itemType: 'statement_line',
          status: 'unmatched',
          txnDate: { lte: asOfDate },
        },
      }),
    ]);

    // Ledger balance = statement balance - unreconciled deposits + unreconciled withdrawals
    const ledgerBalance = statementBalance - unreconciledDeposits + unreconciledWithdrawals;
    const difference = ledgerBalance - statementBalance;

    return {
      bankAccountCode: query.bankAccountCode,
      asOfDate: asOfDate.toISOString().slice(0, 10),
      statementBalance: DecimalHelper.toDecimal(statementBalance).toFixed(2),
      ledgerBalance: DecimalHelper.toDecimal(ledgerBalance).toFixed(2),
      unreconciledDeposits: DecimalHelper.toDecimal(unreconciledDeposits).toFixed(2),
      unreconciledWithdrawals: DecimalHelper.toDecimal(unreconciledWithdrawals).toFixed(2),
      difference: DecimalHelper.toDecimal(difference).toFixed(2),
      matchedCount,
      unmatchedCount,
    };
  }
}
