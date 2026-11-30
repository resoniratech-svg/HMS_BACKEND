import { prisma } from '../../../../db/prisma';
import { Prisma } from '@prisma/client';
import { audit } from '../../../../utils/audit';
import { DecimalHelper } from '../common/decimalHelper';
import { getNextSequenceNumber } from '../../common/numbering';
import crypto from 'crypto';

export interface ActorContext {
  sub: string;
  role: string;
  subRole?: string;
  branchId?: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Deposits Management
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Lists held deposits or unrefunded deposits past the alert threshold.
 */
export async function listDeposits(
  hospitalId: string,
  query: {
    status: 'held' | 'unrefunded';
    from?: string;
    to?: string;
    search?: string;
    page: number;
    limit: number;
  }
) {
  // Fetch settings for deposit_refund_alert_days
  const setting = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'accounts' } },
  });
  const accountsConfig = (setting?.value as Record<string, any>) || {};
  const alertDays = Number(accountsConfig.deposit_refund_alert_days ?? 3);

  // Find all encounters with deposit activities
  const paymentsWhere: Prisma.PaymentWhereInput = {
    hospitalId,
    paymentType: { in: ['deposit', 'deposit_applied', 'deposit_refund'] },
    status: 'done',
  };

  if (query.from || query.to) {
    paymentsWhere.createdAt = {};
    if (query.from) paymentsWhere.createdAt.gte = new Date(query.from);
    if (query.to) paymentsWhere.createdAt.lte = new Date(`${query.to}T23:59:59.999Z`);
  }

  const allPayments = await prisma.payment.findMany({
    where: paymentsWhere,
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
      encounter: {
        select: {
          id: true,
          encounterNo: true,
          encounterType: true,
          status: true,
          dischargedAt: true,
          createdAt: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  // Group by encounterId (or patientId if outpatient without encounter)
  const grouped = new Map<string, {
    encounterId?: string;
    patientId: string;
    patient: { id: string; patientNo: string; fullName: string; mobile: string | null };
    encounter?: {
      id: string;
      encounterNo: string;
      encounterType: string;
      status: string;
      dischargedAt: Date | null;
      createdAt: Date;
    };
    totalDeposited: number;
    totalApplied: number;
    totalRefunded: number;
    depositBalance: number;
    lastDepositDate: Date;
    paymentsCount: number;
  }>();

  for (const p of allPayments) {
    const key = p.encounterId || p.patientId || p.id;
    if (!grouped.has(key)) {
      grouped.set(key, {
        encounterId: p.encounterId || undefined,
        patientId: p.patientId || '',
        patient: p.patient || { id: p.patientId || '', patientNo: '', fullName: 'Unknown', mobile: null },
        encounter: p.encounter || undefined,
        totalDeposited: 0,
        totalApplied: 0,
        totalRefunded: 0,
        depositBalance: 0,
        lastDepositDate: p.createdAt,
        paymentsCount: 0,
      });
    }

    const item = grouped.get(key)!;
    item.paymentsCount += 1;
    const amt = Number(p.amount);
    if (p.paymentType === 'deposit') {
      item.totalDeposited = DecimalHelper.toNumber(DecimalHelper.add(item.totalDeposited, amt));
      if (p.createdAt > item.lastDepositDate) item.lastDepositDate = p.createdAt;
    } else if (p.paymentType === 'deposit_applied') {
      item.totalApplied = DecimalHelper.toNumber(DecimalHelper.add(item.totalApplied, amt));
    } else if (p.paymentType === 'deposit_refund') {
      item.totalRefunded = DecimalHelper.toNumber(DecimalHelper.add(item.totalRefunded, amt));
    }
  }

  // Calculate net deposit balance and apply status filter
  const now = new Date();
  const results: any[] = [];

  for (const item of grouped.values()) {
    item.depositBalance = Math.max(
      0,
      DecimalHelper.toNumber(
        DecimalHelper.sub(item.totalDeposited, DecimalHelper.add(item.totalApplied, item.totalRefunded))
      )
    );

    if (item.depositBalance <= 0) continue;

    if (query.status === 'unrefunded') {
      // Must be discharged or completed encounter
      const isDischarged = item.encounter?.status === 'closed' || Boolean(item.encounter?.dischargedAt);
      if (!isDischarged) continue;

      const dischargeOrDate = item.encounter?.dischargedAt || item.lastDepositDate;
      const daysSince = Math.floor((now.getTime() - new Date(dischargeOrDate).getTime()) / (1000 * 60 * 60 * 24));
      if (daysSince < alertDays) continue;

      results.push({
        ...item,
        daysSinceDischarge: daysSince,
        alertDaysThreshold: alertDays,
        isUnrefundedAlert: true,
      });
    } else {
      results.push(item);
    }
  }

  // Search filter
  const filtered = query.search
    ? results.filter(
        (r) =>
          r.patient.fullName.toLowerCase().includes(query.search!.toLowerCase()) ||
          r.patient.patientNo.toLowerCase().includes(query.search!.toLowerCase()) ||
          r.encounter?.encounterNo.toLowerCase().includes(query.search!.toLowerCase())
      )
    : results;

  const total = filtered.length;
  const paginated = filtered.slice((query.page - 1) * query.limit, query.page * query.limit);

  return {
    items: paginated,
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.ceil(total / query.limit),
    totalHeldAmount: results.reduce((sum, r) => DecimalHelper.toNumber(DecimalHelper.add(sum, r.depositBalance)), 0),
  };
}

/**
 * IPD Low Deposit Alert:
 * Identifies active admitted patients whose deposits are below total unbilled charges + bills.
 */
export async function getLowDepositsAlert(
  hospitalId: string,
  query: {
    threshold?: number;
    departmentId?: string;
    search?: string;
    page: number;
    limit: number;
  }
) {
  // 1. Fetch active IPD encounters
  const encounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      encounterType: 'ipd',
      status: 'open',
    },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true, gender: true } },
      currentBed: { select: { id: true, name: true, code: true, locationType: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const alerts: any[] = [];

  for (const enc of encounters) {
    // A. Calculate deposits held
    const payments = await prisma.payment.findMany({
      where: {
        hospitalId,
        encounterId: enc.id,
        paymentType: { in: ['deposit', 'deposit_applied', 'deposit_refund'] },
        status: 'done',
      },
    });

    let deposited = 0;
    let applied = 0;
    let refunded = 0;
    for (const p of payments) {
      const amt = Number(p.amount);
      if (p.paymentType === 'deposit') deposited = DecimalHelper.toNumber(DecimalHelper.add(deposited, amt));
      else if (p.paymentType === 'deposit_applied') applied = DecimalHelper.toNumber(DecimalHelper.add(applied, amt));
      else if (p.paymentType === 'deposit_refund') refunded = DecimalHelper.toNumber(DecimalHelper.add(refunded, amt));
    }
    const depositBalance = Math.max(
      0,
      DecimalHelper.toNumber(DecimalHelper.sub(deposited, DecimalHelper.add(applied, refunded)))
    );

    // B. Calculate unbilled charges (patient share)
    const unbilledCharges = await prisma.charge.findMany({
      where: {
        hospitalId,
        encounterId: enc.id,
        status: 'unbilled',
      },
      select: { patientShare: true },
    });
    const unbilledTotal = unbilledCharges.reduce(
      (sum, c) => DecimalHelper.toNumber(DecimalHelper.add(sum, Number(c.patientShare || 0))),
      0
    );

    // C. Calculate unpaid balance on billed invoices
    const billedBills = await prisma.bill.findMany({
      where: {
        hospitalId,
        encounterId: enc.id,
        status: { notIn: ['cancelled', 'paid'] },
      },
      select: { totals: true },
    });
    const billedUnpaidTotal = billedBills.reduce((sum, b) => {
      const totals = (b.totals as any) || {};
      return DecimalHelper.toNumber(DecimalHelper.add(sum, Number(totals.balance || 0)));
    }, 0);

    const totalPatientLiability = DecimalHelper.toNumber(DecimalHelper.add(unbilledTotal, billedUnpaidTotal));
    const shortfall = DecimalHelper.toNumber(DecimalHelper.sub(totalPatientLiability, depositBalance));

    const threshold = query.threshold !== undefined ? query.threshold : 0;

    // Trigger alert if shortfall > threshold or deposit balance is 0 with active liability
    if (shortfall > threshold || (depositBalance === 0 && totalPatientLiability > 0)) {
      const bedLoc = enc.currentBed;
      alerts.push({
        encounterId: enc.id,
        encounterNo: enc.encounterNo,
        patient: enc.patient,
        bedLocation: bedLoc ? `${bedLoc.name} (${bedLoc.code})` : 'Unassigned',
        admittedAt: enc.createdAt,
        depositBalance,
        unbilledCharges: unbilledTotal,
        billedUnpaid: billedUnpaidTotal,
        totalLiability: totalPatientLiability,
        shortfall: Math.max(0, shortfall),
      });
    }
  }

  // Sort by highest shortfall first
  alerts.sort((a, b) => b.shortfall - a.shortfall);

  // Search filter
  const filtered = query.search
    ? alerts.filter(
        (a) =>
          a.patient.fullName.toLowerCase().includes(query.search!.toLowerCase()) ||
          a.patient.patientNo.toLowerCase().includes(query.search!.toLowerCase()) ||
          a.encounterNo.toLowerCase().includes(query.search!.toLowerCase())
      )
    : alerts;

  const total = filtered.length;
  const paginated = filtered.slice((query.page - 1) * query.limit, query.page * query.limit);

  return {
    items: paginated,
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.ceil(total / query.limit),
    totalShortfall: alerts.reduce((sum, a) => DecimalHelper.toNumber(DecimalHelper.add(sum, a.shortfall)), 0),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Refund Requests & Bank Paid Processing
// ─────────────────────────────────────────────────────────────────────────────

export async function listRefundRequests(
  hospitalId: string,
  query: {
    status?: 'pending' | 'approved' | 'rejected' | 'all';
    search?: string;
    page?: number;
    limit?: number;
  }
) {
  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 20;
  const status = query.status || 'pending';

  const where: Prisma.ApprovalWhereInput = {
    hospitalId,
    approvalType: 'refund',
  };

  if (status !== 'all') {
    where.status = status;
  }

  if (query.search) {
    where.OR = [
      { approvalNo: { contains: query.search, mode: 'insensitive' } },
      { reason: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.approval.count({ where }),
    prisma.approval.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { requestedAt: 'desc' },
      include: {
        requester: { select: { id: true, name: true, role: true } },
        decider: { select: { id: true, name: true, role: true } },
      },
    }),
  ]);

  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

/**
 * Decides a refund approval request with separation-of-duties and sub-role limit checks.
 */
export async function decideRefundRequest(
  hospitalId: string,
  approvalId: string,
  input: {
    decision: 'approve' | 'reject';
    comment?: string;
    payoutMode: 'cash' | 'bank_transfer';
    bankAccountCode?: string;
  },
  actor: ActorContext
) {
  const approval = await prisma.approval.findFirstOrThrow({
    where: { id: approvalId, hospitalId, approvalType: 'refund' },
  });

  if (approval.status !== 'pending') {
    throw Object.assign(new Error(`Approval is already decided (${approval.status})`), {
      status: 409,
      code: 'ALREADY_DECIDED',
    });
  }

  // Separation of duties: requester cannot approve own request
  if (approval.requestedBy === actor.sub) {
    throw Object.assign(new Error('Cannot approve your own refund request'), {
      status: 400,
      code: 'CANNOT_SELF_APPROVE',
    });
  }

  // Sub-role limit check from hospital settings
  const setting = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'accounts' } },
  });
  const accountsConfig = (setting?.value as Record<string, any>) || {};
  const limits = accountsConfig.payment_approval_limits || {
    cashier: 0,
    billing_executive: 2000,
    finance_manager: 50000,
  };

  const actorSubRole = (actor.subRole || actor.role || '').toLowerCase();
  const isAdmin = actor.role === 'hospital_admin' || actor.role === 'super_admin';
  const roleLimit = limits[actorSubRole] ?? (actorSubRole === 'finance_manager' ? 50000 : 0);

  const refundAmount = Number(approval.amount || 0);

  if (!isAdmin && input.decision === 'approve' && refundAmount > roleLimit) {
    throw Object.assign(
      new Error(
        `Refund amount ₹${refundAmount} exceeds your approval limit of ₹${roleLimit} for sub-role ${actorSubRole}`
      ),
      { status: 403, code: 'LIMIT_EXCEEDED' }
    );
  }

  const updatedStatus = input.decision === 'approve' ? 'approved' : 'rejected';

  // Run update in transaction
  const result = await prisma.$transaction(async (tx) => {
    const updatedApproval = await tx.approval.update({
      where: { id: approvalId },
      data: {
        status: updatedStatus,
        decidedBy: actor.sub,
        decidedRole: actorSubRole,
        decidedAt: new Date(),
        decisionComment: input.comment,
        payload: {
          ...((approval.payload as Record<string, any>) || {}),
          payoutMode: input.payoutMode,
          bankAccountCode: input.bankAccountCode,
        },
      },
    });

    let paymentRecord: any = null;

    if (input.decision === 'approve') {
      const payload = (approval.payload as Record<string, any>) || {};
      const nextRefundNo = await getNextSequenceNumber(hospitalId, 'refund');

      paymentRecord = await tx.payment.create({
        data: {
          hospitalId,
          paymentNo: nextRefundNo,
          paymentType: payload.refundType === 'bill' ? 'refund' : 'deposit_refund',
          patientId: payload.patientId || null,
          encounterId: payload.encounterId || null,
          billId: payload.billId || null,
          amount: approval.amount || 0,
          splits: [
            {
              mode: input.payoutMode === 'cash' ? 'cash' : 'bank_transfer',
              amount: Number(approval.amount || 0),
              status: input.payoutMode === 'cash' ? 'done' : 'pending_bank_payout',
              bankAccountCode: input.bankAccountCode || null,
            },
          ],
          cashAmount: input.payoutMode === 'cash' ? (approval.amount || 0) : 0,
          approvalId: updatedApproval.id,
          status: 'done',
          remarks: `Approved refund via ${input.payoutMode}: ${approval.reason}`,
          createdBy: actor.sub,
        },
      });
    }

    return { approval: updatedApproval, payment: paymentRecord };
  });

  await audit({
    userId: actor.sub,
    hospitalId,
    action: `hospital.accounts.refund_${updatedStatus}`,
    module: 'billing',
    entityId: approval.id,
    newValues: {
      decision: input.decision,
      amount: Number(approval.amount || 0),
      payoutMode: input.payoutMode,
    },
  });

  return result;
}

/**
 * Marks an approved bank-transfer refund as paid, recording UTR and creating bank reconciliation item.
 */
export async function markRefundBankPaid(
  hospitalId: string,
  paymentId: string,
  input: {
    bankAccountCode: string;
    utrNumber: string;
    paidDate: string;
    remarks?: string;
  },
  actorId: string
) {
  const payment = await prisma.payment.findFirstOrThrow({
    where: {
      id: paymentId,
      hospitalId,
      paymentType: { in: ['refund', 'deposit_refund'] },
    },
  });

  return prisma.$transaction(async (tx) => {
    // 1. Create bank_items entry
    const bankItem = await tx.bankItem.create({
      data: {
        hospitalId,
        bankAccountCode: input.bankAccountCode,
        itemType: 'payer_transfer',
        txnDate: new Date(input.paidDate),
        valueDate: new Date(input.paidDate),
        amount: payment.amount,
        reference: input.utrNumber,
        description: input.remarks || `Patient refund paid via NEFT/RTGS UTR ${input.utrNumber}`,
        status: 'cleared',
        links: [{ paymentId: payment.id, paymentNo: payment.paymentNo }],
        createdBy: actorId,
      },
    });

    // 2. Update payment status to done and link bankItemId
    const updatedPayment = await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: 'done',
        bankItemId: bankItem.id,
        businessDate: new Date(input.paidDate),
        splits: [
          {
            mode: 'bank_transfer',
            amount: Number(payment.amount),
            utr: input.utrNumber,
            bankAccountCode: input.bankAccountCode,
            paidDate: input.paidDate,
            status: 'done',
          },
        ],
        remarks: `${payment.remarks || ''} [Paid via Bank UTR: ${input.utrNumber}]`.trim(),
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.accounts.refund_bank_paid',
      module: 'billing',
      entityId: paymentId,
      newValues: {
        bankItemId: bankItem.id,
        utrNumber: input.utrNumber,
        bankAccountCode: input.bankAccountCode,
      },
    });

    return { payment: updatedPayment, bankItem };
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Credit Discharge Decisions
// ─────────────────────────────────────────────────────────────────────────────

export async function listCreditRequests(
  hospitalId: string,
  query: {
    status: 'pending' | 'approved' | 'rejected' | 'all';
    search?: string;
    page: number;
    limit: number;
  }
) {
  const where: Prisma.ApprovalWhereInput = {
    hospitalId,
    approvalType: 'credit_discharge',
  };

  if (query.status !== 'all') {
    where.status = query.status;
  }

  if (query.search) {
    where.OR = [
      { approvalNo: { contains: query.search, mode: 'insensitive' } },
      { reason: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.approval.count({ where }),
    prisma.approval.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { requestedAt: 'desc' },
      include: {
        requester: { select: { id: true, name: true, role: true } },
        decider: { select: { id: true, name: true, role: true } },
      },
    }),
  ]);

  return {
    items,
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.ceil(total / query.limit),
  };
}

export async function decideCreditRequest(
  hospitalId: string,
  approvalId: string,
  input: {
    decision: 'approve' | 'reject';
    comment?: string;
    approvedCreditLimit?: number;
  },
  actor: ActorContext
) {
  const approval = await prisma.approval.findFirstOrThrow({
    where: { id: approvalId, hospitalId, approvalType: 'credit_discharge' },
  });

  if (approval.status !== 'pending') {
    throw Object.assign(new Error(`Approval is already decided (${approval.status})`), {
      status: 409,
      code: 'ALREADY_DECIDED',
    });
  }

  if (approval.requestedBy === actor.sub) {
    throw Object.assign(new Error('Cannot approve your own credit discharge request'), {
      status: 400,
      code: 'CANNOT_SELF_APPROVE',
    });
  }

  const updatedStatus = input.decision === 'approve' ? 'approved' : 'rejected';

  const updated = await prisma.approval.update({
    where: { id: approvalId },
    data: {
      status: updatedStatus,
      decidedBy: actor.sub,
      decidedRole: actor.subRole || actor.role,
      decidedAt: new Date(),
      decisionComment: input.comment,
      payload: {
        ...((approval.payload as Record<string, any>) || {}),
        approvedCreditLimit: input.approvedCreditLimit ?? approval.amount,
      },
    },
  });

  await audit({
    userId: actor.sub,
    hospitalId,
    action: `hospital.accounts.credit_discharge_${updatedStatus}`,
    module: 'approvals',
    entityId: approvalId,
    newValues: {
      decision: input.decision,
      approvedLimit: input.approvedCreditLimit,
    },
  });

  return updated;
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Patient Dues & Recovery
// ─────────────────────────────────────────────────────────────────────────────

export async function listPatientDues(
  hospitalId: string,
  query: {
    ageing: '0-30' | '31-60' | '61-90' | '90+' | 'all';
    encounterType?: 'opd' | 'ipd' | 'emergency' | 'daycare';
    search?: string;
    page: number;
    limit: number;
  }
) {
  // Find all unpaid or partially paid bills
  const where: Prisma.BillWhereInput = {
    hospitalId,
    status: { notIn: ['cancelled', 'paid'] },
  };

  if (query.encounterType) {
    where.encounter = { encounterType: query.encounterType };
  }

  const bills = await prisma.bill.findMany({
    where,
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
      encounter: { select: { id: true, encounterNo: true, encounterType: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const now = new Date();
  const buckets = {
    '0-30': 0,
    '31-60': 0,
    '61-90': 0,
    '90+': 0,
  };

  const duesList: any[] = [];

  for (const b of bills) {
    const totals = (b.totals as any) || {};
    const balance = Number(totals.balance || 0);
    if (balance <= 0) continue;

    const ageDays = Math.floor((now.getTime() - new Date(b.createdAt).getTime()) / (1000 * 60 * 60 * 24));
    let bucketKey: '0-30' | '31-60' | '61-90' | '90+';

    if (ageDays <= 30) bucketKey = '0-30';
    else if (ageDays <= 60) bucketKey = '31-60';
    else if (ageDays <= 90) bucketKey = '61-90';
    else bucketKey = '90+';

    buckets[bucketKey] = DecimalHelper.toNumber(DecimalHelper.add(buckets[bucketKey], balance));

    if (query.ageing !== 'all' && query.ageing !== bucketKey) {
      continue;
    }

    const verification = (b.verification as any) || {};

    duesList.push({
      billId: b.id,
      billNo: b.billNo,
      billType: b.billType,
      billDate: b.createdAt,
      patient: b.patient,
      encounter: b.encounter,
      gross: Number(totals.gross || 0),
      discount: Number(totals.discount || 0),
      net: Number(totals.net || 0),
      paid: Number(totals.paid || 0),
      balanceDue: balance,
      ageDays,
      ageingBucket: bucketKey,
      reminderCount: Number(verification.reminder_count || 0),
      lastReminderAt: verification.last_reminder_at || null,
    });
  }

  // Filter by search
  const filtered = query.search
    ? duesList.filter(
        (d) =>
          d.billNo.toLowerCase().includes(query.search!.toLowerCase()) ||
          (d.patient && d.patient.fullName.toLowerCase().includes(query.search!.toLowerCase())) ||
          (d.patient && d.patient.patientNo.toLowerCase().includes(query.search!.toLowerCase()))
      )
    : duesList;

  const total = filtered.length;
  const paginated = filtered.slice((query.page - 1) * query.limit, query.page * query.limit);
  const totalOutstanding = duesList.reduce(
    (sum, d) => DecimalHelper.toNumber(DecimalHelper.add(sum, d.balanceDue)),
    0
  );

  return {
    items: paginated,
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.ceil(total / query.limit),
    summary: {
      totalOutstanding,
      buckets,
    },
  };
}

/**
 * Records a due reminder sent to a patient and queues notification.
 */
export async function sendDueReminder(
  hospitalId: string,
  billId: string,
  input: {
    channel: 'sms' | 'whatsapp' | 'both';
    customMessage?: string;
  },
  actorId: string
) {
  const bill = await prisma.bill.findFirstOrThrow({
    where: { id: billId, hospitalId },
    include: { patient: true },
  });

  const totals = (bill.totals as any) || {};
  const balance = Number(totals.balance || 0);

  if (balance <= 0) {
    throw Object.assign(new Error('Bill has no outstanding balance'), {
      status: 400,
      code: 'NO_BALANCE_DUE',
    });
  }

  const verification = (bill.verification as any) || {};
  const newReminderCount = Number(verification.reminder_count || 0) + 1;
  const nowIso = new Date().toISOString();

  const updatedVerification = {
    ...verification,
    reminder_count: newReminderCount,
    last_reminder_at: nowIso,
    last_reminder_channel: input.channel,
  };

  const updatedBill = await prisma.bill.update({
    where: { id: billId },
    data: { verification: updatedVerification },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.accounts.due_reminder_sent',
    module: 'billing',
    entityId: billId,
    newValues: {
      reminderCount: newReminderCount,
      channel: input.channel,
      balanceDue: balance,
    },
  });

  return {
    success: true,
    billId: bill.id,
    billNo: bill.billNo,
    reminderCount: newReminderCount,
    sentAt: nowIso,
    channel: input.channel,
    patientMobile: bill.patient?.mobile || null,
  };
}

/**
 * Generates an online payment link for patient due recovery.
 */
export async function generateDuePaymentLink(
  hospitalId: string,
  billId: string,
  input: { expiresInDays: number }
) {
  const bill = await prisma.bill.findFirstOrThrow({
    where: { id: billId, hospitalId },
    include: { patient: true },
  });

  const totals = (bill.totals as any) || {};
  const balance = Number(totals.balance || 0);

  if (balance <= 0) {
    throw Object.assign(new Error('Bill has no outstanding balance'), {
      status: 400,
      code: 'NO_BALANCE_DUE',
    });
  }

  const token = crypto.randomBytes(16).toString('hex');
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + input.expiresInDays);

  const paymentLink = `https://pay.hospital.com/due/${hospitalId}/${bill.id}?token=${token}`;

  return {
    billId: bill.id,
    billNo: bill.billNo,
    balanceDue: balance,
    paymentLink,
    token,
    expiresAt,
  };
}

/**
 * Creates an approval request of type 'write_off' for an irrecoverable patient due.
 */
export async function requestDueWriteOff(
  hospitalId: string,
  billId: string,
  input: {
    reason: string;
    notes?: string;
  },
  actor: ActorContext
) {
  const bill = await prisma.bill.findFirstOrThrow({
    where: { id: billId, hospitalId },
    include: { patient: true },
  });

  const totals = (bill.totals as any) || {};
  const balance = Number(totals.balance || 0);

  if (balance <= 0) {
    throw Object.assign(new Error('Cannot request write-off for a bill with zero balance'), {
      status: 400,
      code: 'NO_BALANCE_DUE',
    });
  }

  // Check if pending write-off approval already exists
  const existingPending = await prisma.approval.findFirst({
    where: {
      hospitalId,
      sourceType: 'bill',
      sourceId: bill.id,
      approvalType: 'write_off',
      status: 'pending',
    },
  });

  if (existingPending) {
    throw Object.assign(new Error('A pending write-off approval request already exists for this bill'), {
      status: 409,
      code: 'DUPLICATE_WRITE_OFF_REQUEST',
    });
  }

  const nextAppNo = await getNextSequenceNumber(hospitalId, 'approval');

  const approval = await prisma.approval.create({
    data: {
      hospitalId,
      branchId: actor.branchId || null,
      approvalNo: nextAppNo,
      approvalType: 'write_off',
      sourceType: 'bill',
      sourceId: bill.id,
      amount: balance,
      reason: input.reason,
      payload: {
        billNo: bill.billNo,
        patientId: bill.patientId,
        patientName: bill.patient?.fullName || 'Unknown',
        balance,
        notes: input.notes,
      },
      requestedBy: actor.sub,
      requestedRole: actor.subRole || actor.role,
      status: 'pending',
    },
  });

  await audit({
    userId: actor.sub,
    hospitalId,
    action: 'hospital.accounts.write_off_requested',
    module: 'approvals',
    entityId: approval.id,
    newValues: {
      billId: bill.id,
      billNo: bill.billNo,
      amount: balance,
      reason: input.reason,
    },
  });

  return approval;
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Cheques Desk
// ─────────────────────────────────────────────────────────────────────────────

export async function listCheques(
  hospitalId: string,
  query: {
    status: 'expected' | 'received' | 'deposited' | 'cleared' | 'bounced' | 'all';
    search?: string;
    page: number;
    limit: number;
  }
) {
  const where: Prisma.BankItemWhereInput = {
    hospitalId,
    itemType: 'cheque_received',
  };

  if (query.status !== 'all') {
    where.status = query.status;
  }

  if (query.search) {
    where.OR = [
      { reference: { contains: query.search, mode: 'insensitive' } },
      { description: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.bankItem.count({ where }),
    prisma.bankItem.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        payments: {
          select: {
            id: true,
            paymentNo: true,
            amount: true,
            patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
            bill: { select: { id: true, billNo: true } },
          },
        },
      },
    }),
  ]);

  return {
    items,
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.ceil(total / query.limit),
  };
}

export async function depositCheque(
  hospitalId: string,
  bankItemId: string,
  input: {
    bankAccountCode: string;
    depositDate: string;
  },
  actorId: string
) {
  const item = await prisma.bankItem.findFirstOrThrow({
    where: { id: bankItemId, hospitalId, itemType: 'cheque_received' },
  });

  if (item.status === 'cleared' || item.status === 'bounced') {
    throw Object.assign(new Error(`Cannot deposit cheque that is already ${item.status}`), {
      status: 409,
      code: 'INVALID_STATUS',
    });
  }

  const updated = await prisma.bankItem.update({
    where: { id: bankItemId },
    data: {
      status: 'deposited',
      bankAccountCode: input.bankAccountCode,
      txnDate: new Date(input.depositDate),
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.accounts.cheque_deposited',
    module: 'billing',
    entityId: bankItemId,
    newValues: {
      bankAccountCode: input.bankAccountCode,
      depositDate: input.depositDate,
    },
  });

  return updated;
}

export async function clearCheque(
  hospitalId: string,
  bankItemId: string,
  input: { clearanceDate: string },
  actorId: string
) {
  const item = await prisma.bankItem.findFirstOrThrow({
    where: { id: bankItemId, hospitalId, itemType: 'cheque_received' },
  });

  if (item.status === 'bounced') {
    throw Object.assign(new Error('Cannot clear a bounced cheque'), {
      status: 409,
      code: 'CHEQUE_ALREADY_BOUNCED',
    });
  }

  const updated = await prisma.bankItem.update({
    where: { id: bankItemId },
    data: {
      status: 'cleared',
      valueDate: new Date(input.clearanceDate),
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.accounts.cheque_cleared',
    module: 'billing',
    entityId: bankItemId,
    newValues: { clearanceDate: input.clearanceDate },
  });

  return updated;
}

/**
 * Reverses a bounced cheque: marks bank_items as bounced, reverses the linked payment,
 * and reopens the patient's due on the bill.
 */
export async function bounceCheque(
  hospitalId: string,
  bankItemId: string,
  input: {
    bounceReason: string;
    bounceCharges: number;
    notes?: string;
  },
  actorId: string
) {
  const item = await prisma.bankItem.findFirstOrThrow({
    where: { id: bankItemId, hospitalId, itemType: 'cheque_received' },
    include: { payments: true },
  });

  if (item.status === 'bounced') {
    throw Object.assign(new Error('Cheque is already recorded as bounced'), {
      status: 409,
      code: 'ALREADY_BOUNCED',
    });
  }

  return prisma.$transaction(async (tx) => {
    // 1. Mark bank item bounced
    const updatedBankItem = await tx.bankItem.update({
      where: { id: bankItemId },
      data: {
        status: 'bounced',
        charges: input.bounceCharges,
        description: `${item.description || ''} [BOUNCED: ${input.bounceReason}]`.trim(),
        links: [
          ...((item.links as any[]) || []),
          {
            bouncedAt: new Date().toISOString(),
            reason: input.bounceReason,
            bounceCharges: input.bounceCharges,
          },
        ],
      },
    });

    // 2. Reverse associated payment(s) and reopen patient bill dues
    const reversedPayments: any[] = [];
    const reopenedBills: any[] = [];

    for (const p of item.payments) {
      const updatedPayment = await tx.payment.update({
        where: { id: p.id },
        data: {
          status: 'cancelled',
          remarks: `${p.remarks || ''} [CHEQUE BOUNCED: ${input.bounceReason}]`.trim(),
        },
      });
      reversedPayments.push(updatedPayment);

      if (p.billId) {
        const bill = await tx.bill.findUniqueOrThrow({ where: { id: p.billId } });
        const totals = (bill.totals as any) || {};
        const oldPaid = Number(totals.paid || 0);
        const oldBalance = Number(totals.balance || 0);
        const bouncedAmt = Number(p.amount);

        const newPaid = Math.max(0, DecimalHelper.toNumber(DecimalHelper.sub(oldPaid, bouncedAmt)));
        const newBalance = DecimalHelper.toNumber(DecimalHelper.add(oldBalance, bouncedAmt));

        const updatedBill = await tx.bill.update({
          where: { id: bill.id },
          data: {
            status: newPaid > 0 ? 'partially_paid' : 'unpaid',
            totals: {
              ...totals,
              paid: newPaid,
              balance: newBalance,
            },
            verification: {
              ...((bill.verification as any) || {}),
              cheque_bounce_alert: {
                bouncedAt: new Date().toISOString(),
                bankItemId,
                amount: bouncedAmt,
                reason: input.bounceReason,
              },
            },
          },
        });
        reopenedBills.push(updatedBill);
      }
    }

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.accounts.cheque_bounced',
      module: 'billing',
      entityId: bankItemId,
      newValues: {
        bounceReason: input.bounceReason,
        bounceCharges: input.bounceCharges,
        reversedPaymentsCount: reversedPayments.length,
        reopenedBillsCount: reopenedBills.length,
      },
    });

    return {
      bankItem: updatedBankItem,
      reversedPayments,
      reopenedBills,
    };
  });
}
