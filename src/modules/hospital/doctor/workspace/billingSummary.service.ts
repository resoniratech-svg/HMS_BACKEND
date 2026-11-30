import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { Decimal } from '@prisma/client/runtime/library';

export interface DiscountInput {
  amount?: number;
  percentage?: number;
  reason: string;
  chargeId?: string;
}

export async function getBillingSummary(hospitalId: string, encounterId: string) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    select: {
      id: true,
      payer: true,
      status: true,
      patient: {
        select: { id: true, patientNo: true, fullName: true, payer: true },
      },
    },
  });

  if (!encounter) {
    throw new Error('ENCOUNTER_NOT_FOUND');
  }

  // 1. Fetch active charges
  const charges = await prisma.charge.findMany({
    where: {
      hospitalId,
      encounterId,
      status: { not: 'cancelled' },
    },
    select: {
      id: true,
      sourceType: true,
      serviceCode: true,
      serviceName: true,
      serviceDate: true,
      qty: true,
      rate: true,
      gross: true,
      discount: true,
      discountReason: true,
      net: true,
      patientShare: true,
      payerShare: true,
      status: true,
    },
    orderBy: { serviceDate: 'asc' },
  });

  let totalGross = new Decimal(0);
  let totalDiscount = new Decimal(0);
  let totalNet = new Decimal(0);
  let totalPatientShare = new Decimal(0);
  let totalPayerShare = new Decimal(0);
  let unbilledCharges = new Decimal(0);
  let billedCharges = new Decimal(0);

  const categoryTotals: Record<string, { count: number; gross: Decimal; net: Decimal }> = {};

  charges.forEach((c) => {
    const gross = new Decimal(c.gross.toString());
    const discount = new Decimal(c.discount.toString());
    const net = new Decimal(c.net.toString());
    const patShare = new Decimal(c.patientShare.toString());
    const payShare = new Decimal(c.payerShare.toString());

    totalGross = totalGross.plus(gross);
    totalDiscount = totalDiscount.plus(discount);
    totalNet = totalNet.plus(net);
    totalPatientShare = totalPatientShare.plus(patShare);
    totalPayerShare = totalPayerShare.plus(payShare);

    if (c.status === 'unbilled') {
      unbilledCharges = unbilledCharges.plus(net);
    } else {
      billedCharges = billedCharges.plus(net);
    }

    const cat = c.sourceType || 'other';
    if (!categoryTotals[cat]) {
      categoryTotals[cat] = { count: 0, gross: new Decimal(0), net: new Decimal(0) };
    }
    categoryTotals[cat].count += 1;
    categoryTotals[cat].gross = categoryTotals[cat].gross.plus(gross);
    categoryTotals[cat].net = categoryTotals[cat].net.plus(net);
  });

  // 2. Fetch payments & deposits
  const payments = await prisma.payment.findMany({
    where: {
      hospitalId,
      encounterId,
      status: 'done',
    },
    select: {
      id: true,
      paymentNo: true,
      paymentType: true,
      amount: true,
      createdAt: true,
    },
  });

  let totalDeposits = new Decimal(0);
  let totalRefunds = new Decimal(0);
  let totalReceipts = new Decimal(0);

  payments.forEach((p) => {
    const amt = new Decimal(p.amount.toString());
    if (p.paymentType === 'deposit') {
      totalDeposits = totalDeposits.plus(amt);
    } else if (p.paymentType === 'refund') {
      totalRefunds = totalRefunds.plus(amt);
    } else if (p.paymentType === 'receipt') {
      totalReceipts = totalReceipts.plus(amt);
    }
  });

  const depositBalance = totalDeposits.minus(totalRefunds);

  // 3. Payer details
  const payerData = (encounter.payer as any) || (encounter.patient.payer as any) || { type: 'cash' };
  const approvalLimit = payerData.preAuthAmount ? new Decimal(payerData.preAuthAmount) : null;
  const remainingApproval = approvalLimit ? approvalLimit.minus(totalPayerShare) : null;

  return {
    encounterId,
    payer: {
      type: payerData.type || 'cash',
      tpaName: payerData.tpaName || null,
      insuranceCompany: payerData.insuranceCompany || null,
      claimNo: payerData.claimNo || null,
      approvalLimit: approvalLimit ? approvalLimit.toNumber() : null,
      remainingApproval: remainingApproval ? remainingApproval.toNumber() : null,
      coPayPercent: payerData.coPayPercent ?? 0,
    },
    totals: {
      totalGross: totalGross.toNumber(),
      totalDiscount: totalDiscount.toNumber(),
      totalNet: totalNet.toNumber(),
      totalPatientShare: totalPatientShare.toNumber(),
      totalPayerShare: totalPayerShare.toNumber(),
      unbilledCharges: unbilledCharges.toNumber(),
      billedCharges: billedCharges.toNumber(),
      depositBalance: depositBalance.toNumber(),
      totalPaid: totalReceipts.toNumber(),
      estimatedBalanceDue: totalPatientShare.minus(totalReceipts).minus(depositBalance).toNumber(),
    },
    categories: Object.entries(categoryTotals).map(([category, val]) => ({
      category,
      count: val.count,
      gross: val.gross.toNumber(),
      net: val.net.toNumber(),
    })),
    chargesCount: charges.length,
  };
}

export async function requestOrApplyDiscount(
  hospitalId: string,
  encounterId: string,
  userId: string,
  userRole: string,
  input: DiscountInput,
) {
  // Doctor discretionary limit: max 10% or ₹1,000 without requiring administrative approval
  const DOCTOR_DISCRETIONARY_MAX_PERCENT = 10;
  const DOCTOR_DISCRETIONARY_MAX_AMOUNT = 1000;

  return prisma.$transaction(async (tx) => {
    let charge = null;
    let baseAmount = new Decimal(0);

    if (input.chargeId) {
      charge = await tx.charge.findFirst({
        where: { id: input.chargeId, hospitalId, encounterId },
      });
      if (!charge) throw new Error('CHARGE_NOT_FOUND');
      baseAmount = new Decimal(charge.gross.toString());
    } else {
      const summary = await getBillingSummary(hospitalId, encounterId);
      baseAmount = new Decimal(summary.totals.unbilledCharges);
    }

    let discountAmount = new Decimal(0);
    if (input.amount) {
      discountAmount = new Decimal(input.amount);
    } else if (input.percentage) {
      discountAmount = baseAmount.times(input.percentage).dividedBy(100);
    }

    if (discountAmount.lessThanOrEqualTo(0)) {
      throw new Error('INVALID_DISCOUNT_AMOUNT');
    }

    const percent = baseAmount.isZero() ? 0 : discountAmount.dividedBy(baseAmount).times(100).toNumber();

    // Check if within doctor's discretionary authority
    const withinLimit =
      discountAmount.toNumber() <= DOCTOR_DISCRETIONARY_MAX_AMOUNT &&
      percent <= DOCTOR_DISCRETIONARY_MAX_PERCENT;

    if (withinLimit && charge) {
      // Apply directly to charge
      const net = baseAmount.minus(discountAmount);
      const updatedCharge = await tx.charge.update({
        where: { id: charge.id },
        data: {
          discount: discountAmount.toNumber(),
          discountReason: input.reason,
          discountBy: userId,
          net: net.toNumber(),
          patientShare: net.toNumber(),
        },
      });

      await audit({
        userId,
        hospitalId,
        action: 'charge.discount_applied',
        module: 'billing',
        entityId: charge.id,
        newValues: { discount: discountAmount.toNumber(), reason: input.reason },
      });

      return {
        applied: true,
        type: 'direct_discount',
        discountAmount: discountAmount.toNumber(),
        charge: updatedCharge,
      };
    }

    // Exceeds discretionary limit: generate an approval request
    const approvalNo = await getNextSequenceNumber(hospitalId, 'approval');
    const approval = await tx.approval.create({
      data: {
        hospitalId,
        approvalNo,
        approvalType: 'discount',
        sourceType: charge ? 'charge' : 'encounter',
        sourceId: charge ? charge.id : encounterId,
        amount: discountAmount.toNumber(),
        reason: input.reason,
        payload: {
          encounterId,
          chargeId: charge?.id ?? null,
          requestedPercentage: percent,
          requestedAmount: discountAmount.toNumber(),
          baseAmount: baseAmount.toNumber(),
        },
        requestedBy: userId,
        requestedRole: userRole,
        status: 'pending',
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'approval.requested',
      module: 'billing',
      entityId: approval.id,
      newValues: { approvalNo, approvalType: 'discount', amount: discountAmount.toNumber() },
    });

    return {
      applied: false,
      type: 'approval_requested',
      message: 'Discount exceeds doctor discretionary threshold. Approval request submitted to hospital administration.',
      approvalId: approval.id,
      approvalNo: approval.approvalNo,
      status: approval.status,
    };
  });
}
