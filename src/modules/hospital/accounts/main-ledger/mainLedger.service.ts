import { prisma } from '../../../../db/prisma';
import { Prisma } from '@prisma/client';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { requestApproval } from '../../approvals/approvals.service';
import { DecimalHelper } from '../common/decimalHelper';
import PDFDocument from 'pdfkit';

export interface OpenMainLedgerInput {
  date?: string;
  openingCounted: number;
  openingDenoms?: Record<string, number>;
  branchId?: string | null;
}

export interface ReceiveHandoverInput {
  counted: number;
  denominations?: Record<string, number>;
  differenceReason?: string;
}

export interface PettyCashInput {
  category: string;
  amount: number;
  paidTo: string;
  reason: string;
  attachment?: Record<string, any>;
}

export interface FloatInput {
  counterId: string;
  amount: number;
  notes?: string;
}

export interface OtherReceiptInput {
  category: string;
  amount: number;
  reason: string;
  receivedFrom?: string;
}

export interface BankDepositInput {
  bankAccountCode: string;
  amount: number;
  slipNo: string;
  attachment?: Record<string, any>;
}

export interface CloseMainLedgerInput {
  counted: number;
  denominations: Record<string, number>;
  closingNotes?: string;
}

export async function getMainLedger(hospitalId: string, branchId?: string | null, targetDate?: string) {
  const d = targetDate ? new Date(targetDate) : new Date();
  const dateStr = d.toISOString().split('T')[0];
  const queryDate = new Date(dateStr);

  const where: any = {
    hospitalId,
    ledgerType: 'main',
    businessDate: queryDate,
  };
  if (branchId) {
    where.branchId = branchId;
  }

  const ledger = await prisma.cashLedger.findFirst({
    where,
    include: {
      user: { select: { id: true, name: true, email: true } },
      dayClosedUser: { select: { id: true, name: true, email: true } },
      entries: {
        orderBy: { createdAt: 'asc' },
        include: {
          sourceLedger: {
            select: {
              id: true,
              ledgerNo: true,
              counter: { select: { id: true, code: true, name: true } },
              user: { select: { id: true, name: true } },
            },
          },
        },
      },
    },
  });

  if (!ledger) {
    return {
      exists: false,
      date: dateStr,
      ledger: null,
    };
  }

  // Calculate live breakdown
  const opening = DecimalHelper.toDecimal(ledger.openingBalance);
  let handoversIn = new Prisma.Decimal(0);
  let otherReceipts = new Prisma.Decimal(0);
  let pettyCashOut = new Prisma.Decimal(0);
  let floatsOut = new Prisma.Decimal(0);
  let bankDepositsOut = new Prisma.Decimal(0);

  for (const e of ledger.entries) {
    const amt = DecimalHelper.toDecimal(e.amount);
    switch (e.entryType) {
      case 'handover_in':
        handoversIn = handoversIn.add(amt);
        break;
      case 'other_receipt':
      case 'payer_cash_receipt':
        otherReceipts = otherReceipts.add(amt);
        break;
      case 'petty_cash':
      case 'expenditure':
        pettyCashOut = pettyCashOut.add(amt);
        break;
      case 'float_to_counter':
      case 'float_out':
        floatsOut = floatsOut.add(amt);
        break;
      case 'bank_deposit':
        bankDepositsOut = bankDepositsOut.add(amt);
        break;
    }
  }

  const totalIn = handoversIn.add(otherReceipts);
  const totalOut = pettyCashOut.add(floatsOut).add(bankDepositsOut);
  const expectedCashInSafe = opening.add(totalIn).sub(totalOut);

  return {
    exists: true,
    date: dateStr,
    ledger,
    summary: {
      openingBalance: DecimalHelper.toNumber(opening),
      handoversIn: DecimalHelper.toNumber(handoversIn),
      otherReceipts: DecimalHelper.toNumber(otherReceipts),
      totalIn: DecimalHelper.toNumber(totalIn),
      pettyCashOut: DecimalHelper.toNumber(pettyCashOut),
      floatsOut: DecimalHelper.toNumber(floatsOut),
      bankDepositsOut: DecimalHelper.toNumber(bankDepositsOut),
      totalOut: DecimalHelper.toNumber(totalOut),
      expectedCashInSafe: DecimalHelper.toNumber(expectedCashInSafe),
      countedClosing: ledger.countedClosing ? DecimalHelper.toNumber(ledger.countedClosing) : null,
      difference: ledger.difference ? DecimalHelper.toNumber(ledger.difference) : null,
      status: ledger.status,
    },
  };
}

export async function openMainLedger(
  hospitalId: string,
  input: OpenMainLedgerInput,
  actorId: string,
  branchId?: string | null
) {
  const d = input.date ? new Date(input.date) : new Date();
  const dateStr = d.toISOString().split('T')[0];
  const businessDate = new Date(dateStr);
  const targetBranchId = input.branchId ?? branchId ?? null;

  // Check if main ledger already exists for this branch & business date
  const existing = await prisma.cashLedger.findFirst({
    where: {
      hospitalId,
      branchId: targetBranchId,
      ledgerType: 'main',
      businessDate,
    },
  });

  if (existing) {
    throw Object.assign(
      new Error(`Main cash ledger already exists for business date ${dateStr} (${existing.ledgerNo})`),
      { status: 409, code: 'MAIN_LEDGER_ALREADY_OPEN' }
    );
  }

  const ledgerNo = await getNextSequenceNumber(hospitalId, 'main_ledger');

  const ledger = await prisma.cashLedger.create({
    data: {
      hospitalId,
      branchId: targetBranchId,
      ledgerNo,
      ledgerType: 'main',
      userId: actorId,
      shiftName: 'Day',
      openedAt: new Date(),
      businessDate,
      openingBalance: input.openingCounted,
      openingDenoms: input.openingDenoms ?? {},
      status: 'open',
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.accounts.main_ledger_opened',
    module: 'billing',
    entityId: ledger.id,
    newValues: {
      ledgerNo: ledger.ledgerNo,
      businessDate: dateStr,
      openingBalance: input.openingCounted,
    },
  });

  return ledger;
}

export async function getPendingHandovers(hospitalId: string, branchId?: string | null) {
  const where: any = {
    hospitalId,
    ledgerType: 'counter',
    status: 'handed_over',
  };
  if (branchId) {
    where.counter = { branchId };
  }

  const pending = await prisma.cashLedger.findMany({
    where,
    include: {
      counter: { select: { id: true, code: true, name: true, branchId: true } },
      user: { select: { id: true, name: true, employeeCode: true } },
    },
    orderBy: { closedAt: 'desc' },
  });

  return pending.map((l) => {
    const handoverData = (l.handover as any) || {};
    return {
      id: l.id,
      ledgerNo: l.ledgerNo,
      counter: l.counter,
      cashier: l.user,
      shiftName: l.shiftName,
      openedAt: l.openedAt,
      closedAt: l.closedAt,
      countedClosing: l.countedClosing,
      expectedHandover: handoverData.to_accounts ?? l.countedClosing ?? l.expectedClosing,
      floatKept: handoverData.float_kept ?? 0,
      handoverDetails: handoverData,
    };
  });
}

export async function receiveHandover(
  hospitalId: string,
  counterLedgerId: string,
  input: ReceiveHandoverInput,
  actor: { sub: string; role: string; branchId?: string | null }
) {
  // 1. Fetch counter ledger and ensure it is in handed_over status
  const counterLedger = await prisma.cashLedger.findFirstOrThrow({
    where: { id: counterLedgerId, hospitalId },
    include: { counter: true },
  });

  if (counterLedger.status === 'received') {
    throw Object.assign(new Error('This counter ledger handover has already been received'), {
      status: 409,
      code: 'HANDOVER_ALREADY_RECEIVED',
    });
  }

  if (counterLedger.status !== 'handed_over') {
    throw Object.assign(new Error(`Counter ledger status is "${counterLedger.status}", expected "handed_over"`), {
      status: 400,
      code: 'INVALID_LEDGER_STATUS',
    });
  }

  // 2. Find today's active open main cash ledger
  const todayStr = new Date().toISOString().split('T')[0];
  const todayDate = new Date(todayStr);

  const mainLedger = await prisma.cashLedger.findFirst({
    where: {
      hospitalId,
      ledgerType: 'main',
      status: 'open',
      businessDate: todayDate,
    },
  });

  if (!mainLedger) {
    throw Object.assign(
      new Error(`No open Main Cash Ledger found for today (${todayStr}). Please open the main cash ledger first.`),
      { status: 409, code: 'NO_OPEN_MAIN_LEDGER' }
    );
  }

  // 3. Compare counted with expected
  const handoverData = (counterLedger.handover as any) || {};
  const expectedAmount = Number(handoverData.to_accounts ?? counterLedger.countedClosing ?? 0);
  const counted = Number(input.counted);
  const difference = Number((counted - expectedAmount).toFixed(2));

  let differenceApprovalId: string | null = null;
  const allowedDifference = 50; // Threshold before approval
  if (Math.abs(difference) > allowedDifference) {
    const approval = await requestApproval(
      hospitalId,
      {
        approvalType: 'cash_difference',
        sourceType: 'cash_ledger',
        sourceId: counterLedger.id,
        amount: Math.abs(difference),
        reason:
          input.differenceReason ||
          `Handover cash difference of ₹${difference} on counter ${counterLedger.counter?.name ?? counterLedger.ledgerNo}`,
        payload: {
          counterLedgerNo: counterLedger.ledgerNo,
          expectedAmount,
          countedAmount: counted,
          difference,
        },
      },
      actor
    );
    differenceApprovalId = approval.id;
  }

  return prisma.$transaction(async (tx) => {
    // 4. Record handover_in entry in main cash ledger
    const entry = await tx.cashLedgerEntry.create({
      data: {
        hospitalId,
        ledgerId: mainLedger.id,
        sourceLedgerId: counterLedger.id,
        entryType: 'handover_in',
        amount: counted,
        direction: 'in',
        reason: `Cash handover from counter ${counterLedger.counter?.name ?? counterLedger.ledgerNo}`,
        countedAmount: counted,
        difference,
        differenceReason: input.differenceReason ?? null,
        approvalId: differenceApprovalId,
        attachment: input.denominations ? { denominations: input.denominations } : undefined,
        status: 'counted',
        createdBy: actor.sub,
      },
    });

    // 5. Update counter ledger status to 'received'
    const updatedCounterHandover = {
      ...handoverData,
      received_by: actor.sub,
      received_at: new Date().toISOString(),
      main_ledger_id: mainLedger.id,
      counted_amount: counted,
      difference,
    };

    const updatedCounterLedger = await tx.cashLedger.update({
      where: { id: counterLedger.id },
      data: {
        status: 'received',
        handover: updatedCounterHandover,
      },
    });

    await audit({
      userId: actor.sub,
      hospitalId,
      action: 'hospital.accounts.handover_received',
      module: 'billing',
      entityId: counterLedger.id,
      newValues: {
        mainLedgerNo: mainLedger.ledgerNo,
        counted,
        expectedAmount,
        difference,
        differenceApprovalId,
      },
    });

    return {
      mainLedgerEntry: entry,
      counterLedger: updatedCounterLedger,
      difference,
      requiresApproval: Boolean(differenceApprovalId),
    };
  });
}

export async function recordPettyCash(
  hospitalId: string,
  mainLedgerId: string,
  input: PettyCashInput,
  actor: { sub: string; role: string; branchId?: string | null }
) {
  const mainLedger = await prisma.cashLedger.findFirstOrThrow({
    where: { id: mainLedgerId, hospitalId, ledgerType: 'main', status: 'open' },
  });

  // Verify statutory cash payment limit from settings (Section 40A(3), default ₹10,000)
  const settingsRec = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'accounts' } },
  });
  const accountsSettings = (settingsRec?.value as any) || {};
  const cashLimit = Number(accountsSettings.cash_payment_limit ?? 10000);

  if (input.amount > cashLimit) {
    throw Object.assign(
      new Error(`Cash disbursement of ₹${input.amount} exceeds statutory limit of ₹${cashLimit} per transaction (Section 40A(3))`),
      { status: 409, code: 'CASH_LIMIT' }
    );
  }

  // Check approval limit
  let approvalId: string | null = null;
  const approvalThreshold = 2000;
  if (input.amount > approvalThreshold) {
    const approval = await requestApproval(
      hospitalId,
      {
        approvalType: 'payment_out',
        sourceType: 'cash_ledger_entry',
        sourceId: mainLedger.id,
        amount: input.amount,
        reason: `Petty cash disbursement for ${input.category}: ${input.reason}`,
        payload: {
          category: input.category,
          paidTo: input.paidTo,
          amount: input.amount,
        },
      },
      actor
    );
    approvalId = approval.id;
  }

  const voucherNo = await getNextSequenceNumber(hospitalId, 'petty_cash');

  const entry = await prisma.cashLedgerEntry.create({
    data: {
      hospitalId,
      ledgerId: mainLedger.id,
      entryType: 'petty_cash',
      categoryCode: input.category,
      amount: input.amount,
      direction: 'out',
      reason: input.reason,
      paidTo: input.paidTo,
      voucherNo,
      attachment: input.attachment ?? undefined,
      approvalId,
      status: 'counted',
      createdBy: actor.sub,
    },
  });

  await audit({
    userId: actor.sub,
    hospitalId,
    action: 'hospital.accounts.petty_cash_disbursed',
    module: 'billing',
    entityId: entry.id,
    newValues: {
      voucherNo,
      category: input.category,
      amount: input.amount,
      paidTo: input.paidTo,
    },
  });

  return entry;
}

export async function disburseFloat(
  hospitalId: string,
  mainLedgerId: string,
  input: FloatInput,
  actorId: string
) {
  const mainLedger = await prisma.cashLedger.findFirstOrThrow({
    where: { id: mainLedgerId, hospitalId, ledgerType: 'main', status: 'open' },
  });

  const counter = await prisma.location.findFirstOrThrow({
    where: { id: input.counterId, hospitalId, locationType: 'counter' },
  });

  const entry = await prisma.cashLedgerEntry.create({
    data: {
      hospitalId,
      ledgerId: mainLedger.id,
      entryType: 'float_to_counter',
      amount: input.amount,
      direction: 'out',
      reason: input.notes || `Cash float issued to counter "${counter.name}"`,
      paidTo: counter.name,
      status: 'counted',
      createdBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.accounts.float_issued',
    module: 'billing',
    entityId: entry.id,
    newValues: {
      counterId: counter.id,
      counterName: counter.name,
      amount: input.amount,
    },
  });

  return entry;
}

export async function recordOtherReceipt(
  hospitalId: string,
  mainLedgerId: string,
  input: OtherReceiptInput,
  actorId: string
) {
  const mainLedger = await prisma.cashLedger.findFirstOrThrow({
    where: { id: mainLedgerId, hospitalId, ledgerType: 'main', status: 'open' },
  });

  const entry = await prisma.cashLedgerEntry.create({
    data: {
      hospitalId,
      ledgerId: mainLedger.id,
      entryType: 'other_receipt',
      categoryCode: input.category,
      amount: input.amount,
      direction: 'in',
      reason: input.reason,
      paidTo: input.receivedFrom ?? null,
      status: 'counted',
      createdBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.accounts.other_receipt_recorded',
    module: 'billing',
    entityId: entry.id,
    newValues: {
      category: input.category,
      amount: input.amount,
      reason: input.reason,
    },
  });

  return entry;
}

export async function recordBankDeposit(
  hospitalId: string,
  mainLedgerId: string,
  input: BankDepositInput,
  actorId: string
) {
  const mainLedger = await prisma.cashLedger.findFirstOrThrow({
    where: { id: mainLedgerId, hospitalId, ledgerType: 'main', status: 'open' },
  });

  const voucherNo = await getNextSequenceNumber(hospitalId, 'bank_deposit');
  const depositDate = mainLedger.businessDate ?? new Date();

  return prisma.$transaction(async (tx) => {
    // 1. Create bank_item of type cash_deposit
    const bankItem = await tx.bankItem.create({
      data: {
        hospitalId,
        bankAccountCode: input.bankAccountCode,
        itemType: 'cash_deposit',
        txnDate: depositDate,
        valueDate: depositDate,
        amount: input.amount,
        reference: input.slipNo,
        description: `Cash deposit from Main Cash Ledger ${mainLedger.ledgerNo}`,
        expectedAmount: input.amount,
        status: 'deposited',
        createdBy: actorId,
      },
    });

    // 2. Create entry in main ledger
    const entry = await tx.cashLedgerEntry.create({
      data: {
        hospitalId,
        ledgerId: mainLedger.id,
        entryType: 'bank_deposit',
        amount: input.amount,
        direction: 'out',
        reason: `Cash deposited to ${input.bankAccountCode} (Slip: ${input.slipNo})`,
        voucherNo,
        bankItemId: bankItem.id,
        attachment: input.attachment ?? undefined,
        status: 'counted',
        createdBy: actorId,
      },
    });

    // 3. Link bankItem back to entry
    await tx.bankItem.update({
      where: { id: bankItem.id },
      data: {
        links: [{ type: 'ledger_entry', id: entry.id, amount: input.amount }],
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.accounts.bank_deposit_recorded',
      module: 'billing',
      entityId: entry.id,
      newValues: {
        voucherNo,
        bankAccountCode: input.bankAccountCode,
        amount: input.amount,
        slipNo: input.slipNo,
        bankItemId: bankItem.id,
      },
    });

    return {
      entry,
      bankItem,
    };
  });
}

export async function closeMainLedger(
  hospitalId: string,
  mainLedgerId: string,
  input: CloseMainLedgerInput,
  actor: { sub: string; role: string; branchId?: string | null }
) {
  const current = await getMainLedger(hospitalId, undefined, undefined);
  if (!current.exists || !current.ledger || current.ledger.id !== mainLedgerId) {
    throw Object.assign(new Error('Main cash ledger not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const expectedClosing = current.summary.expectedCashInSafe;
  const counted = Number(input.counted);
  const difference = Number((counted - expectedClosing).toFixed(2));

  // Check for any unhanded counter ledgers for today
  const pendingHandovers = await getPendingHandovers(hospitalId);
  const unhandedWarnings = pendingHandovers.map((p) => p.ledgerNo);

  const updated = await prisma.cashLedger.update({
    where: { id: mainLedgerId },
    data: {
      status: 'closed',
      expectedClosing,
      countedClosing: counted,
      closingDenoms: input.denominations,
      difference,
      differenceReason: input.closingNotes ?? null,
      dayClosedAt: new Date(),
      dayClosedBy: actor.sub,
    },
  });

  await audit({
    userId: actor.sub,
    hospitalId,
    action: 'hospital.accounts.main_ledger_closed',
    module: 'billing',
    entityId: updated.id,
    newValues: {
      expectedClosing,
      countedClosing: counted,
      difference,
      unhandedCountersCount: unhandedWarnings.length,
    },
  });

  return {
    ledger: updated,
    summary: {
      expectedClosing,
      countedClosing: counted,
      difference,
      unhandedCounters: unhandedWarnings,
    },
  };
}

export async function generateMainLedgerPdf(hospitalId: string, mainLedgerId: string): Promise<Buffer> {
  const ledger = await prisma.cashLedger.findFirstOrThrow({
    where: { id: mainLedgerId, hospitalId },
    include: {
      hospital: true,
      user: { select: { name: true } },
      dayClosedUser: { select: { name: true } },
      entries: {
        orderBy: { createdAt: 'asc' },
        include: {
          sourceLedger: {
            select: {
              ledgerNo: true,
              counter: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const buffers: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', (err: any) => reject(err));

    // Hospital Header
    doc.fontSize(16).text(ledger.hospital.name, { align: 'center' });
    doc.fontSize(12).text('MAIN CASH LEDGER (DAILY DAY CLOSE)', { align: 'center' });
    doc.moveDown(0.5);

    const bizDateStr = ledger.businessDate
      ? new Date(ledger.businessDate).toISOString().split('T')[0]
      : 'N/A';
    doc.fontSize(10).text(`Ledger No: ${ledger.ledgerNo}   |   Date: ${bizDateStr}   |   Status: ${ledger.status.toUpperCase()}`);
    doc.text(`Cashier: ${ledger.user?.name ?? 'Accounts Staff'}   |   Closed By: ${ledger.dayClosedUser?.name ?? 'Not Closed'}`);
    doc.moveDown();

    // Opening Balance
    doc.fontSize(11).text(`Opening Cash Balance in Safe: ₹${Number(ledger.openingBalance).toFixed(2)}`, { underline: true });
    doc.moveDown(0.5);

    // Line items
    doc.fontSize(10).text('TRANSACTIONS TRAIL:');
    doc.moveDown(0.3);

    let runningCash = Number(ledger.openingBalance);

    for (const e of ledger.entries) {
      const amt = Number(e.amount);
      const sign = e.direction === 'in' ? '+' : '-';
      runningCash = e.direction === 'in' ? runningCash + amt : runningCash - amt;

      const desc = e.voucherNo ? `[${e.voucherNo}] ${e.reason}` : e.reason;
      doc.fontSize(9).text(
        `${e.createdAt.toISOString().slice(11, 16)}  |  ${e.entryType.toUpperCase().padEnd(16)}  |  ${sign}₹${amt.toFixed(2).padStart(9)}  |  Bal: ₹${runningCash.toFixed(2).padStart(9)}  |  ${desc}`
      );
    }

    doc.moveDown();
    doc.fontSize(11).text('CLOSING SUMMARY:');
    doc.fontSize(10).text(`Expected Safe Balance: ₹${Number(ledger.expectedClosing ?? runningCash).toFixed(2)}`);
    if (ledger.countedClosing !== null) {
      doc.text(`Physical Counted Cash: ₹${Number(ledger.countedClosing).toFixed(2)}`);
      doc.text(`Difference: ₹${Number(ledger.difference ?? 0).toFixed(2)} (${ledger.differenceReason ?? 'None'})`);
    }

    doc.moveDown(2);
    doc.fontSize(9).text('Prepared By: _______________________          Verified By: _______________________', { align: 'center' });

    doc.end();
  });
}

export async function generateVoucherPdf(hospitalId: string, voucherNo: string): Promise<Buffer> {
  const entry = await prisma.cashLedgerEntry.findFirst({
    where: { voucherNo, hospitalId },
    include: {
      hospital: true,
      ledger: true,
    },
  });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A5', layout: 'landscape' });
    const buffers: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', (err: any) => reject(err));

    const hospitalName = entry?.hospital.name ?? 'HOSPITAL MANAGEMENT SYSTEM';
    doc.fontSize(14).text(hospitalName, { align: 'center' });
    const title = entry?.entryType === 'petty_cash' ? 'PETTY CASH VOUCHER' : 'BANK CASH DEPOSIT SLIP';
    doc.fontSize(12).text(title, { align: 'center' });
    doc.moveDown(0.5);

    doc.fontSize(10).text(`Voucher No: ${voucherNo}   |   Date: ${entry ? entry.createdAt.toISOString().split('T')[0] : new Date().toISOString().split('T')[0]}`);
    doc.text(`Main Ledger Ref: ${entry?.ledger.ledgerNo ?? 'N/A'}`);
    doc.moveDown();

    if (entry) {
      doc.fontSize(10).text(`Paid To / Deposited By: ${entry.paidTo ?? 'Bearer'}`);
      doc.text(`Amount: ₹${Number(entry.amount).toFixed(2)}`);
      doc.text(`Category / Purpose: ${entry.categoryCode ?? entry.entryType}`);
      doc.text(`Particulars: ${entry.reason}`);
    } else {
      doc.fontSize(10).text('Voucher record details not found.');
    }

    doc.moveDown(2);
    doc.fontSize(9).text('Receiver Signature: __________________          Cashier Signature: __________________');

    doc.end();
  });
}
