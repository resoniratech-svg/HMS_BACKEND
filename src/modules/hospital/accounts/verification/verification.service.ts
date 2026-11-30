import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { DecimalHelper } from '../common/decimalHelper';

export interface ListBillsFilter {
  from?: string;
  to?: string;
  counter?: string;
  user?: string;
  shift?: string;
  type?: string;
  verification?: 'pending' | 'verified' | 'flagged';
  flags?: string;
  page?: number;
  limit?: number;
}

export async function listBillsForVerification(hospitalId: string, filter: ListBillsFilter) {
  const page = filter.page ?? 1;
  const limit = filter.limit ?? 50;
  const skip = (page - 1) * limit;

  const where: any = { hospitalId };

  if (filter.verification) {
    where.verificationStatus = filter.verification;
  }

  if (filter.type) {
    where.billType = filter.type;
  }

  if (filter.counter) {
    where.counterId = filter.counter;
  }

  if (filter.user) {
    where.createdBy = filter.user;
  }

  if (filter.from || filter.to) {
    where.createdAt = {};
    if (filter.from) {
      where.createdAt.gte = new Date(filter.from);
    }
    if (filter.to) {
      const toDate = new Date(filter.to);
      toDate.setHours(23, 59, 59, 999);
      where.createdAt.lte = toDate;
    }
  }

  const [bills, total] = await Promise.all([
    prisma.bill.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        patient: {
          select: { id: true, patientNo: true, fullName: true, mobile: true, gender: true },
        },
        counter: {
          select: { id: true, code: true, name: true },
        },
        charges: {
          select: { id: true, serviceCode: true, serviceName: true, gross: true, discount: true, net: true },
        },
        payments: {
          select: { id: true, paymentNo: true, paymentType: true, amount: true, status: true },
        },
      },
    }),
    prisma.bill.count({ where }),
  ]);

  return {
    bills: bills.map((b) => ({
      id: b.id,
      billNo: b.billNo,
      billType: b.billType,
      createdAt: b.createdAt,
      patient: b.patient,
      customer: b.customer,
      counter: b.counter,
      createdBy: b.createdBy,
      totals: b.totals,
      status: b.status,
      verificationStatus: b.verificationStatus,
      verification: b.verification,
      chargesCount: b.charges.length,
      paymentsCount: b.payments.length,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getBillVerificationDetail(hospitalId: string, billId: string) {
  const bill = await prisma.bill.findFirstOrThrow({
    where: { id: billId, hospitalId },
    include: {
      patient: true,
      encounter: {
        select: {
          id: true,
          encounterNo: true,
          encounterType: true,
          payer: true,
          payerType: true,
          payerStatus: true,
          admittedAt: true,
          dischargedAt: true,
        },
      },
      counter: true,
      charges: {
        include: {
          priceItem: { select: { id: true, itemCode: true, name: true, amount: true } },
          discountApproval: { select: { id: true, approvalNo: true, status: true, decidedBy: true } },
        },
      },
      payments: {
        include: {
          approval: { select: { id: true, approvalNo: true, status: true } },
        },
      },
      cancelApproval: true,
      payerParty: { select: { id: true, code: true, name: true, partyType: true } },
      payerInvoice: { select: { id: true, invoiceNo: true, status: true } },
    },
  });

  // Run audit checks on this specific bill
  const checks: string[] = [];

  // Check 1: Price / Rate discrepancy
  for (const c of bill.charges) {
    if (c.priceItem && !DecimalHelper.isEqual(c.rate, c.priceItem.amount)) {
      checks.push(`Rate mismatch on "${c.serviceName}": billed @ ₹${c.rate}, tariff is ₹${c.priceItem.amount}`);
    }
  }

  // Check 2: Unapproved discount
  const billTotals = (bill.totals as any) || {};
  const discountTotal = DecimalHelper.toDecimal(billTotals.discount ?? 0);
  if (discountTotal.gt(0)) {
    const hasUnapprovedDiscounts = bill.charges.some(
      (c) => DecimalHelper.toDecimal(c.discount).gt(0) && !c.discountApprovalId
    );
    if (hasUnapprovedDiscounts && discountTotal.gt(500)) {
      checks.push(`Discretionary discount of ₹${discountTotal} applied without approval reference`);
    }
  }

  // Check 3: Refund without approval
  const unapprovedRefund = bill.payments.find(
    (p) => p.paymentType === 'refund' && !p.approvalId
  );
  if (unapprovedRefund) {
    checks.push(`Refund payment ${unapprovedRefund.paymentNo} (₹${unapprovedRefund.amount}) recorded without approval`);
  }

  // Check 4: Bill cancelled after payment
  if (bill.status === 'cancelled') {
    const successfulPayments = bill.payments.filter((p) => p.status === 'done' && p.paymentType === 'receipt');
    if (successfulPayments.length > 0) {
      checks.push('Bill was cancelled after successful receipt payments were recorded');
    }
  }

  return {
    bill,
    checks,
  };
}

export async function verifyBill(hospitalId: string, billId: string, actorId: string) {
  const bill = await prisma.bill.findFirstOrThrow({
    where: { id: billId, hospitalId },
  });

  const updatedVerification = {
    ...((bill.verification as object) || {}),
    verified: true,
    verified_at: new Date().toISOString(),
    verified_by: actorId,
    flagged: false,
    flag_reason: null,
  };

  const updated = await prisma.bill.update({
    where: { id: bill.id },
    data: {
      verificationStatus: 'verified',
      verification: updatedVerification,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.accounts.bill_verified',
    module: 'billing',
    entityId: bill.id,
    newValues: {
      billNo: bill.billNo,
      verificationStatus: 'verified',
    },
  });

  return updated;
}

export async function verifyBatch(hospitalId: string, billIds: string[], actorId: string) {
  const now = new Date().toISOString();

  const result = await prisma.$transaction(async (tx) => {
    const updatedCount = await tx.bill.updateMany({
      where: {
        id: { in: billIds },
        hospitalId,
      },
      data: {
        verificationStatus: 'verified',
      },
    });

    for (const id of billIds) {
      await audit({
        userId: actorId,
        hospitalId,
        action: 'hospital.accounts.bill_verified_batch',
        module: 'billing',
        entityId: id,
        newValues: { verificationStatus: 'verified', verifiedAt: now },
      });
    }

    return updatedCount;
  });

  return { verifiedCount: result.count };
}

export async function flagBill(hospitalId: string, billId: string, reason: string, actorId: string) {
  const bill = await prisma.bill.findFirstOrThrow({
    where: { id: billId, hospitalId },
  });

  const updatedVerification = {
    ...((bill.verification as object) || {}),
    flagged: true,
    flag_reason: reason,
    flagged_at: new Date().toISOString(),
    flagged_by: actorId,
    verified: false,
  };

  const updated = await prisma.bill.update({
    where: { id: bill.id },
    data: {
      verificationStatus: 'flagged',
      verification: updatedVerification,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.accounts.bill_flagged',
    module: 'billing',
    entityId: bill.id,
    newValues: {
      billNo: bill.billNo,
      verificationStatus: 'flagged',
      reason,
    },
  });

  return updated;
}

export async function resolveFlag(
  hospitalId: string,
  billId: string,
  note: string | undefined,
  actorId: string
) {
  const bill = await prisma.bill.findFirstOrThrow({
    where: { id: billId, hospitalId },
  });

  const updatedVerification = {
    ...((bill.verification as object) || {}),
    flagged: false,
    resolved: true,
    resolved_reason: note ?? 'Flag resolved by Accounts',
    resolved_at: new Date().toISOString(),
    resolved_by: actorId,
    verified: true,
  };

  const updated = await prisma.bill.update({
    where: { id: bill.id },
    data: {
      verificationStatus: 'verified',
      verification: updatedVerification,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.accounts.bill_flag_resolved',
    module: 'billing',
    entityId: bill.id,
    newValues: {
      billNo: bill.billNo,
      verificationStatus: 'verified',
      note,
    },
  });

  return updated;
}

export async function runBillAuditChecks(hospitalId: string, targetDate?: string) {
  const dateObj = targetDate ? new Date(targetDate) : new Date();
  const startOfDay = new Date(dateObj);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(dateObj);
  endOfDay.setHours(23, 59, 59, 999);

  const bills = await prisma.bill.findMany({
    where: {
      hospitalId,
      createdAt: { gte: startOfDay, lte: endOfDay },
    },
    include: {
      charges: {
        include: { priceItem: true },
      },
      payments: true,
      patient: { select: { id: true, patientNo: true, fullName: true } },
    },
  });

  const flaggedIssues: Array<{
    billId: string;
    billNo: string;
    patientName: string;
    issueType: 'rate_mismatch' | 'discount_without_approval' | 'refund_without_approval' | 'cancelled_after_payment' | 'duplicate_service';
    description: string;
  }> = [];

  for (const bill of bills) {
    const patientName = bill.patient?.fullName ?? (bill.customer as any)?.name ?? 'Walk-in';

    // 1. Rate mismatch
    for (const c of bill.charges) {
      if (c.priceItem && !DecimalHelper.isEqual(c.rate, c.priceItem.amount)) {
        flaggedIssues.push({
          billId: bill.id,
          billNo: bill.billNo,
          patientName,
          issueType: 'rate_mismatch',
          description: `Service "${c.serviceName}" billed @ ₹${c.rate}, standard tariff is ₹${c.priceItem.amount}`,
        });
      }
    }

    // 2. Discount without approval
    const totals = (bill.totals as any) || {};
    const disc = DecimalHelper.toDecimal(totals.discount ?? 0);
    if (disc.gt(500)) {
      const hasUnapproved = bill.charges.some(
        (c) => DecimalHelper.toDecimal(c.discount).gt(0) && !c.discountApprovalId
      );
      if (hasUnapproved) {
        flaggedIssues.push({
          billId: bill.id,
          billNo: bill.billNo,
          patientName,
          issueType: 'discount_without_approval',
          description: `Total discount ₹${disc} exceeds discretionary limit without approval`,
        });
      }
    }

    // 3. Refund without approval
    const unapprovedRefund = bill.payments.find(
      (p) => p.paymentType === 'refund' && !p.approvalId
    );
    if (unapprovedRefund) {
      flaggedIssues.push({
        billId: bill.id,
        billNo: bill.billNo,
        patientName,
        issueType: 'refund_without_approval',
        description: `Refund payment ${unapprovedRefund.paymentNo} (₹${unapprovedRefund.amount}) has no approval link`,
      });
    }

    // 4. Cancelled after payment
    if (bill.status === 'cancelled') {
      const receipts = bill.payments.filter((p) => p.status === 'done' && p.paymentType === 'receipt');
      if (receipts.length > 0) {
        flaggedIssues.push({
          billId: bill.id,
          billNo: bill.billNo,
          patientName,
          issueType: 'cancelled_after_payment',
          description: `Bill marked cancelled but holds valid receipt payments`,
        });
      }
    }

    // 5. Duplicate service billed
    const serviceCodesSeen = new Set<string>();
    for (const c of bill.charges) {
      if (serviceCodesSeen.has(c.serviceCode)) {
        flaggedIssues.push({
          billId: bill.id,
          billNo: bill.billNo,
          patientName,
          issueType: 'duplicate_service',
          description: `Duplicate charge for service code "${c.serviceCode}" within same bill`,
        });
      } else {
        serviceCodesSeen.add(c.serviceCode);
      }
    }
  }

  return {
    date: startOfDay.toISOString().split('T')[0],
    totalBillsAudited: bills.length,
    flaggedIssuesCount: flaggedIssues.length,
    issues: flaggedIssues,
  };
}
