import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { postChargeCore } from '../../core/charges.core';
import {
  createBillCore,
  generateBillPreviewCore,
  getBillByIdCore,
  listBillsCore,
  lockFinalBillCore,
  requestBillCancellationCore,
} from '../../core/bills.core';
import { recordPaymentCore, PaymentSplit } from '../../core/payments.core';
import { releaseOrdersOnPaymentCore } from '../../core/orders.core';
import { sanitizeOrdersForReceptionist } from '../../common/clinicalShield';
import { requestApproval } from '../../approvals/approvals.service';
import { validateCoupon, redeemCoupon } from '../coupons/coupons.service';
import {
  OpdConsultationBillingInput,
  OrderServicesBillingInput,
  PreviewBillInput,
  IpdDepositInput,
  IpdEstimateInput,
  IpdFinalBillInput,
} from './billing.schemas';

/**
 * Searches price items available for counter billing
 */
export async function searchPriceItems(
  hospitalId: string,
  query: {
    search?: string;
    departmentId?: string;
    priceType?: string;
    limit?: number;
  },
) {
  const where: any = { hospitalId, status: 'active' };
  if (query.departmentId) where.departmentId = query.departmentId;
  if (query.priceType) where.priceType = query.priceType;
  if (query.search) {
    where.OR = [
      { name: { contains: query.search.trim(), mode: 'insensitive' } },
      { itemCode: { contains: query.search.trim(), mode: 'insensitive' } },
    ];
  }

  const items = await prisma.priceItem.findMany({
    where,
    take: query.limit ?? 50,
    orderBy: { name: 'asc' },
    include: {
      department: { select: { id: true, name: true, code: true } },
    },
  });

  return items.map((i) => ({
    id: i.id,
    itemCode: i.itemCode,
    name: i.name,
    priceType: i.priceType,
    amount: Number(i.amount),
    gstPercent: Number(i.gstPercent),
    department: i.department,
    attributes: i.attributes,
  }));
}

/**
 * Gets unpaid service orders for counter billing (sanitized via Clinical Shield)
 */
export async function getUnpaidOrders(
  hospitalId: string,
  filter: { patientId?: string; encounterId?: string },
) {
  const where: any = {
    hospitalId,
    paymentStatus: 'unpaid',
    status: { in: ['placed', 'unpaid'] },
  };

  if (filter.patientId) where.patientId = filter.patientId;
  if (filter.encounterId) where.encounterId = filter.encounterId;

  const orders = await prisma.serviceOrder.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
      encounter: { select: { id: true, encounterNo: true } },
    },
  });

  return sanitizeOrdersForReceptionist(orders);
}

/**
 * Validates consultation pricing and follow-up validity rules (Module 5a)
 */
async function resolveConsultationFee(
  hospitalId: string,
  input: {
    doctorId: string;
    departmentId?: string;
    patientId: string;
    visitType: 'new' | 'follow_up' | 'free_follow_up';
    isEmergency?: boolean;
    overrideRate?: number;
  },
) {
  if (input.overrideRate !== undefined) {
    return {
      rate: input.overrideRate,
      isFreeFollowUp: false,
      priceItemId: null,
      serviceName: 'Consultation',
      serviceCode: 'OPD-CONSULT',
    };
  }

  // 1. Check for free follow-up
  if (input.visitType === 'free_follow_up' || input.visitType === 'follow_up') {
    // Check previous visit to this doctor within 7 days
    const validityDays = 7;
    const sinceDate = new Date();
    sinceDate.setDate(sinceDate.getDate() - validityDays);

    const prevEncounter = await prisma.encounter.findFirst({
      where: {
        hospitalId,
        patientId: input.patientId,
        doctorUserId: input.doctorId,
        status: { notIn: ['cancelled', 'merged'] },
        arrivedAt: { gte: sinceDate },
      },
      orderBy: { arrivedAt: 'desc' },
    });

    if (prevEncounter && input.visitType === 'free_follow_up') {
      return {
        rate: 0,
        isFreeFollowUp: true,
        priceItemId: null,
        serviceName: `Free Follow-up Consultation (within ${validityDays} days)`,
        serviceCode: 'OPD-FOLLOWUP-FREE',
      };
    }
  }

  // 2. Fetch doctor-specific consultation price item
  let priceItem = await prisma.priceItem.findFirst({
    where: {
      hospitalId,
      priceType: 'consultation',
      doctorUserId: input.doctorId,
      status: 'active',
    },
  });

  // 3. Fallback to department consultation price item
  if (!priceItem && input.departmentId) {
    priceItem = await prisma.priceItem.findFirst({
      where: {
        hospitalId,
        priceType: 'consultation',
        departmentId: input.departmentId,
        status: 'active',
      },
    });
  }

  // 4. Default standard fallback
  let rate = priceItem ? Number(priceItem.amount) : 500;
  if (input.isEmergency) {
    rate += 200; // Emergency surcharge
  }

  return {
    rate,
    isFreeFollowUp: false,
    priceItemId: priceItem?.id ?? null,
    serviceName: priceItem?.name ?? (input.isEmergency ? 'Emergency Consultation' : 'Doctor Consultation'),
    serviceCode: priceItem?.itemCode ?? 'OPD-CONSULT',
  };
}

/**
 * OPD Consultation Billing (Module 5a)
 */
export async function billOpdConsultation(
  hospitalId: string,
  input: OpdConsultationBillingInput,
  actor: { sub: string; role: string; branchId?: string | null },
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: input.encounterId, hospitalId },
  });

  // Resolve consultation price
  const feeInfo = await resolveConsultationFee(hospitalId, {
    doctorId: input.doctorId,
    departmentId: input.departmentId ?? encounter.departmentId ?? undefined,
    patientId: input.patientId,
    visitType: input.visitType,
    isEmergency: input.isEmergency,
    overrideRate: input.rate,
  });

  let couponId: string | null = null;
  let couponDiscount = 0;

  // Coupon handling
  if (input.couponCode) {
    const couponRes = await validateCoupon(hospitalId, {
      code: input.couponCode,
      patientId: input.patientId,
      departmentId: input.departmentId,
      billAmount: feeInfo.rate,
      serviceType: 'consultation',
    });

    if (couponRes.valid && couponRes.coupon) {
      couponId = couponRes.coupon.id;
      couponDiscount = couponRes.calculatedDiscount;
    }
  }

  // Discount & Approval check (receptionist threshold limit: max 10% or ₹100 without approval)
  let discount = Number(input.discount || 0);
  let discountApprovalId: string | null = null;
  const maxUnapprovedDiscountPercent = 10;
  const requestedPercent = feeInfo.rate > 0 ? (discount / feeInfo.rate) * 100 : 0;

  if (requestedPercent > maxUnapprovedDiscountPercent && actor.role === 'receptionist') {
    const approval = await requestApproval(
      hospitalId,
      {
        approvalType: 'discount',
        sourceType: 'charge',
        amount: discount,
        reason: input.discountReason ?? `Consultation discount exceeding ${maxUnapprovedDiscountPercent}%`,
        payload: {
          rate: feeInfo.rate,
          discount,
          requestedPercent,
          patientId: input.patientId,
        },
      },
      actor,
    );
    discountApprovalId = approval.id;
  }

  // 1. Post Charge
  const charge = await postChargeCore(
    hospitalId,
    {
      encounterId: encounter.id,
      patientId: input.patientId,
      sourceType: 'consultation',
      priceItemId: feeInfo.priceItemId,
      serviceCode: feeInfo.serviceCode,
      serviceName: feeInfo.serviceName,
      rate: feeInfo.rate,
      qty: 1,
      discount,
      discountReason: input.discountReason,
      discountApprovalId,
      couponId,
      doctorUserId: input.doctorId,
    },
    actor.sub,
  );

  // 2. Create Bill
  const bill = await createBillCore(
    hospitalId,
    {
      billType: 'opd',
      encounterId: encounter.id,
      patientId: input.patientId,
      chargeIds: [charge.id],
      counterId: input.counterId,
      ledgerId: input.ledgerId,
      couponId,
      couponDiscount,
      discountTotal: discount,
      discountReason: input.discountReason,
      branchId: actor.branchId,
    },
    actor.sub,
  );

  // 3. Mark coupon used if applied
  if (couponId && couponDiscount > 0) {
    await redeemCoupon(hospitalId, couponId, {
      billId: bill.id,
      encounterId: encounter.id,
      patientId: input.patientId,
      discountApplied: couponDiscount,
    }, actor.sub);
  }

  // 4. Record Payment if splits provided
  let payment: any = null;
  const netDue = Number((bill.totals as any).net);

  if (input.paymentSplits && input.paymentSplits.length > 0) {
    const totalSplitAmount = input.paymentSplits.reduce((sum, s) => sum + Number(s.amount), 0);
    payment = await recordPaymentCore(
      hospitalId,
      {
        paymentType: 'receipt',
        encounterId: encounter.id,
        patientId: input.patientId,
        billId: bill.id,
        amount: totalSplitAmount,
        splits: input.paymentSplits as PaymentSplit[],
        counterId: input.counterId,
        ledgerId: input.ledgerId,
        remarks: input.remarks,
      },
      actor.sub,
    );

    bill.status = totalSplitAmount >= netDue ? 'paid' : 'partially_paid';
  }

  // 5. Update Encounter Queue Status to 'waiting' if it was 'booked' or 'arrived'
  if (encounter.queueStatus === 'booked' || encounter.queueStatus === 'arrived') {
    await prisma.encounter.update({
      where: { id: encounter.id },
      data: { queueStatus: 'waiting' },
    });
  }

  return {
    bill,
    charge,
    payment,
    netDue,
  };
}

/**
 * Diagnostics & Services Billing (Module 5b: Lab, Radiology, Procedures, Packages)
 */
export async function billOrderServices(
  hospitalId: string,
  input: OrderServicesBillingInput,
  actor: { sub: string; role: string; branchId?: string | null },
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: input.encounterId, hospitalId },
  });

  const createdChargeIds: string[] = [];

  // 1. If serviceOrderIds provided, convert them to charges
  if (input.serviceOrderIds && input.serviceOrderIds.length > 0) {
    const orders = await prisma.serviceOrder.findMany({
      where: {
        id: { in: input.serviceOrderIds },
        hospitalId,
        encounterId: encounter.id,
      },
    });

    for (const order of orders) {
      // Find price item
      const priceItem = await prisma.priceItem.findFirst({
        where: {
          hospitalId,
          itemCode: order.serviceCode,
          status: 'active',
        },
      });

      const rate = priceItem ? Number(priceItem.amount) : 300;
      const gstPercent = priceItem ? Number(priceItem.gstPercent) : 0;

      const charge = await postChargeCore(
        hospitalId,
        {
          encounterId: encounter.id,
          patientId: input.patientId,
          sourceType: order.orderType as any,
          sourceId: order.id,
          priceItemId: priceItem?.id ?? null,
          serviceCode: order.serviceCode,
          serviceName: order.serviceName,
          rate,
          qty: 1,
          gstPercent,
        },
        actor.sub,
      );

      // Link charge to service order
      await prisma.serviceOrder.update({
        where: { id: order.id },
        data: { chargeId: charge.id },
      });

      createdChargeIds.push(charge.id);
    }
  }

  // 2. If direct items provided
  if (input.items && input.items.length > 0) {
    for (const item of input.items) {
      const charge = await postChargeCore(
        hospitalId,
        {
          encounterId: encounter.id,
          patientId: input.patientId,
          sourceType: item.sourceType,
          priceItemId: item.priceItemId ?? null,
          serviceCode: item.serviceCode,
          serviceName: item.serviceName,
          rate: item.rate,
          qty: item.qty,
          discount: item.discount,
          discountReason: item.discountReason,
          gstPercent: item.gstPercent,
          nonPayable: item.nonPayable,
          doctorUserId: item.doctorUserId ?? null,
        },
        actor.sub,
      );
      createdChargeIds.push(charge.id);
    }
  }

  if (createdChargeIds.length === 0) {
    throw Object.assign(
      new Error('At least one service order or billing item is required to create a bill'),
      { status: 422, code: 'NO_BILLING_ITEMS' },
    );
  }

  // Coupon handling
  let couponId: string | null = null;
  let couponDiscount = 0;
  if (input.couponCode) {
    const preview = await generateBillPreviewCore(hospitalId, encounter.id, createdChargeIds);
    const couponRes = await validateCoupon(hospitalId, {
      code: input.couponCode,
      patientId: input.patientId,
      billAmount: preview.totals.net,
      serviceType: input.billType,
    });

    if (couponRes.valid && couponRes.coupon) {
      couponId = couponRes.coupon.id;
      couponDiscount = couponRes.calculatedDiscount;
    }
  }

  // 3. Create Bill
  const bill = await createBillCore(
    hospitalId,
    {
      billType: input.billType,
      encounterId: encounter.id,
      patientId: input.patientId,
      chargeIds: createdChargeIds,
      counterId: input.counterId,
      ledgerId: input.ledgerId,
      couponId,
      couponDiscount,
      discountTotal: input.discountTotal,
      discountReason: input.discountReason,
      branchId: actor.branchId,
    },
    actor.sub,
  );

  // 4. Redeem coupon if applicable
  if (couponId && couponDiscount > 0) {
    await redeemCoupon(hospitalId, couponId, {
      billId: bill.id,
      encounterId: encounter.id,
      patientId: input.patientId,
      discountApplied: couponDiscount,
    }, actor.sub);
  }

  // 5. Record Payment if splits provided
  let payment: any = null;
  const netDue = Number((bill.totals as any).net);
  if (input.paymentSplits && input.paymentSplits.length > 0) {
    const totalSplitAmount = input.paymentSplits.reduce((sum, s) => sum + Number(s.amount), 0);
    payment = await recordPaymentCore(
      hospitalId,
      {
        paymentType: 'receipt',
        encounterId: encounter.id,
        patientId: input.patientId,
        billId: bill.id,
        amount: totalSplitAmount,
        splits: input.paymentSplits as PaymentSplit[],
        counterId: input.counterId,
        ledgerId: input.ledgerId,
        remarks: input.remarks,
      },
      actor.sub,
    );

    bill.status = totalSplitAmount >= netDue ? 'paid' : 'partially_paid';

    // 6. Release Orders upon payment (Rule 11)
    if (input.serviceOrderIds && input.serviceOrderIds.length > 0) {
      await releaseOrdersOnPaymentCore(hospitalId, encounter.id, input.serviceOrderIds, actor.sub);
    }
  }

  return {
    bill,
    chargeIds: createdChargeIds,
    payment,
  };
}

/**
 * Preview Bill calculation (Module 5)
 */
export async function previewBill(hospitalId: string, input: PreviewBillInput) {
  let chargeIds = input.chargeIds || [];

  if (input.serviceOrderIds && input.serviceOrderIds.length > 0) {
    const orders = await prisma.serviceOrder.findMany({
      where: { id: { in: input.serviceOrderIds }, hospitalId },
      select: { chargeId: true },
    });
    chargeIds = [...chargeIds, ...orders.map((o) => o.chargeId).filter(Boolean) as string[]];
  }

  let couponDiscount = 0;
  if (input.couponCode) {
    const couponRes = await validateCoupon(hospitalId, {
      code: input.couponCode,
      patientId: input.patientId,
      billAmount: 1000, // tentative
    });
    if (couponRes.valid) {
      couponDiscount = couponRes.calculatedDiscount;
    }
  }

  return generateBillPreviewCore(hospitalId, input.encounterId, chargeIds, {
    additionalDiscount: input.discountTotal,
    couponDiscount,
  });
}

/**
 * Generates an IPD Estimate (Module 5c)
 */
export async function generateIpdEstimate(hospitalId: string, input: IpdEstimateInput) {
  // Find bed charge
  const bedPriceItem = await prisma.priceItem.findFirst({
    where: {
      hospitalId,
      priceType: 'bed_charge',
      bedTypeCode: input.bedTypeCode,
      status: 'active',
    },
  });

  const dailyBedRate = bedPriceItem ? Number(bedPriceItem.amount) : 1500;
  const totalBedCharges = dailyBedRate * input.estimatedDays;

  // Procedure / Package charges
  let procedureTotal = 0;
  const itemizedList: any[] = [
    {
      item: `Bed Charges (${input.bedTypeCode} x ${input.estimatedDays} days)`,
      rate: dailyBedRate,
      qty: input.estimatedDays,
      amount: totalBedCharges,
    },
  ];

  if (input.packagePriceItemId) {
    const pkg = await prisma.priceItem.findFirst({
      where: { id: input.packagePriceItemId, hospitalId },
    });
    if (pkg) {
      const pkgAmount = Number(pkg.amount);
      procedureTotal += pkgAmount;
      itemizedList.push({
        item: `Package: ${pkg.name}`,
        rate: pkgAmount,
        qty: 1,
        amount: pkgAmount,
      });
    }
  }

  if (input.procedurePriceItemIds && input.procedurePriceItemIds.length > 0) {
    const procs = await prisma.priceItem.findMany({
      where: { id: { in: input.procedurePriceItemIds }, hospitalId },
    });
    for (const p of procs) {
      const pAmount = Number(p.amount);
      procedureTotal += pAmount;
      itemizedList.push({
        item: `Procedure: ${p.name}`,
        rate: pAmount,
        qty: 1,
        amount: pAmount,
      });
    }
  }

  const surgeonFee = Number(input.expectedSurgeonFee || 0);
  if (surgeonFee > 0) {
    itemizedList.push({ item: 'Surgeon Fee', rate: surgeonFee, qty: 1, amount: surgeonFee });
  }

  const anaesthetistFee = Number(input.expectedAnaesthetistFee || 0);
  if (anaesthetistFee > 0) {
    itemizedList.push({ item: 'Anaesthetist Fee', rate: anaesthetistFee, qty: 1, amount: anaesthetistFee });
  }

  const estimatedTotal = totalBedCharges + procedureTotal + surgeonFee + anaesthetistFee;
  const suggestedAdvance = Number((estimatedTotal * 0.3).toFixed(2)); // 30% advance recommended

  return {
    bedTypeCode: input.bedTypeCode,
    estimatedDays: input.estimatedDays,
    dailyBedRate,
    totalBedCharges,
    procedureTotal,
    surgeonFee,
    anaesthetistFee,
    estimatedTotal,
    suggestedAdvance,
    itemizedList,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Records an IPD Advance Deposit (Module 5c & Rule 6)
 */
export async function recordIpdDeposit(
  hospitalId: string,
  input: IpdDepositInput,
  actor: { sub: string; role: string },
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: input.encounterId, hospitalId },
  });

  const payment = await recordPaymentCore(
    hospitalId,
    {
      paymentType: 'deposit',
      encounterId: encounter.id,
      patientId: input.patientId,
      amount: input.amount,
      splits: input.paymentSplits as PaymentSplit[],
      counterId: input.counterId,
      ledgerId: input.ledgerId,
      remarks: input.remarks,
    },
    actor.sub,
  );

  const balance = await getIpdDepositBalance(hospitalId, encounter.id);

  return {
    payment,
    depositBalance: balance,
  };
}

/**
 * Computes available IPD deposit balance for an encounter
 */
export async function getIpdDepositBalance(hospitalId: string, encounterId: string) {
  const payments = await prisma.payment.findMany({
    where: {
      hospitalId,
      encounterId,
      status: 'done',
    },
    select: { paymentType: true, amount: true },
  });

  let totalDeposited = 0;
  let totalApplied = 0;
  let totalRefunded = 0;

  for (const p of payments) {
    const amt = Number(p.amount);
    if (p.paymentType === 'deposit') totalDeposited += amt;
    else if (p.paymentType === 'deposit_applied') totalApplied += amt;
    else if (p.paymentType === 'deposit_refund') totalRefunded += amt;
  }

  const availableBalance = Number(Math.max(0, totalDeposited - totalApplied - totalRefunded).toFixed(2));

  return {
    totalDeposited,
    totalApplied,
    totalRefunded,
    availableBalance,
  };
}

/**
 * Generates an IPD Interim Statement (Module 5c)
 */
export async function getIpdInterimStatement(hospitalId: string, encounterId: string) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
      currentBed: { select: { id: true, code: true, name: true, locationType: true } },
    },
  });

  const charges = await prisma.charge.findMany({
    where: { encounterId, hospitalId, status: { not: 'cancelled' } },
    orderBy: { serviceDate: 'asc' },
  });

  const depositBalance = await getIpdDepositBalance(hospitalId, encounterId);

  let gross = 0;
  let discount = 0;
  let net = 0;
  let payerShare = 0;
  let patientShare = 0;

  for (const c of charges) {
    gross += Number(c.gross);
    discount += Number(c.discount);
    net += Number(c.net);
    payerShare += Number(c.payerShare);
    patientShare += Number(c.patientShare);
  }

  const netBalanceDue = Number(Math.max(0, patientShare - depositBalance.availableBalance).toFixed(2));
  const refundDue = Number(Math.max(0, depositBalance.availableBalance - patientShare).toFixed(2));

  return {
    encounter: {
      id: encounter.id,
      encounterNo: encounter.encounterNo,
      admittedAt: encounter.admittedAt,
      bed: encounter.currentBed,
      patient: encounter.patient,
    },
    chargesSummary: {
      chargesCount: charges.length,
      gross,
      discount,
      net,
      payerShare,
      patientShare,
    },
    depositSummary: depositBalance,
    netBalanceDue,
    refundDue,
    charges,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * IPD Final Bill Settlement & Locking (Module 5c, Rule 8, Rule 14)
 */
export async function settleIpdFinalBill(
  hospitalId: string,
  input: IpdFinalBillInput,
  actor: { sub: string; role: string; branchId?: string | null },
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: input.encounterId, hospitalId },
  });

  // Pre-discharge clearance check: verify active service orders
  const activeOrders = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      encounterId: encounter.id,
      status: { in: ['placed', 'in_progress'] },
    },
  });

  if (activeOrders.length > 0 && !input.bypassUnfinishedOrdersWarning) {
    throw Object.assign(
      new Error(
        `Pre-discharge clearance check failed: ${activeOrders.length} service order(s) are still active/unfinished. Please complete or cancel them before final billing.`,
      ),
      {
        status: 422,
        code: 'UNFINISHED_ORDERS_PENDING',
        details: activeOrders.map((o) => ({ orderNo: o.orderNo, serviceName: o.serviceName, status: o.status })),
      },
    );
  }

  // Fetch all unbilled charges
  const unbilledCharges = await prisma.charge.findMany({
    where: {
      hospitalId,
      encounterId: encounter.id,
      status: 'unbilled',
    },
  });

  if (unbilledCharges.length === 0) {
    throw Object.assign(
      new Error('No unbilled charges found for this encounter'),
      { status: 422, code: 'NO_UNBILLED_CHARGES' },
    );
  }

  const chargeIds = unbilledCharges.map((c) => c.id);

  // 1. Create IPD final bill
  const bill = await createBillCore(
    hospitalId,
    {
      billType: 'ipd_final',
      encounterId: encounter.id,
      patientId: input.patientId,
      chargeIds,
      counterId: input.counterId,
      ledgerId: input.ledgerId,
      discountTotal: input.discounts,
      discountReason: input.discountReason,
      branchId: actor.branchId,
    },
    actor.sub,
  );

  const billTotals = bill.totals as any;
  let remainingDue = Number(billTotals.patient_share ?? billTotals.patientShare ?? 0);

  // 2. Adjust Deposits if requested
  const depositBalance = await getIpdDepositBalance(hospitalId, encounter.id);
  if (input.applyDeposits && depositBalance.availableBalance > 0 && remainingDue > 0) {
    const depositToApply = Math.min(depositBalance.availableBalance, remainingDue);
    await recordPaymentCore(
      hospitalId,
      {
        paymentType: 'deposit_applied',
        encounterId: encounter.id,
        patientId: input.patientId,
        billId: bill.id,
        amount: depositToApply,
        splits: [{ mode: 'deposit' as any, amount: depositToApply }],
        counterId: input.counterId,
        ledgerId: input.ledgerId,
        remarks: 'Deposit applied against IPD Final Bill',
      },
      actor.sub,
    );
    remainingDue = Number((remainingDue - depositToApply).toFixed(2));
  }

  // 3. Settle remaining balance with split payments
  let finalPayment: any = null;
  if (input.paymentSplits && input.paymentSplits.length > 0 && remainingDue > 0) {
    const totalSplit = input.paymentSplits.reduce((sum, s) => sum + Number(s.amount), 0);
    finalPayment = await recordPaymentCore(
      hospitalId,
      {
        paymentType: 'receipt',
        encounterId: encounter.id,
        patientId: input.patientId,
        billId: bill.id,
        amount: totalSplit,
        splits: input.paymentSplits as PaymentSplit[],
        counterId: input.counterId,
        ledgerId: input.ledgerId,
        remarks: input.remarks ?? 'Settlement payment for IPD Final Bill',
      },
      actor.sub,
    );
    remainingDue = Math.max(0, Number((remainingDue - totalSplit).toFixed(2)));
  }

  // 4. Lock final bill (Rule 14)
  const lockedBill = await lockFinalBillCore(hospitalId, bill.id);

  // 5. Update encounter billing clearance flag
  await prisma.encounter.update({
    where: { id: encounter.id },
    data: {
      status: 'discharge_advised',
    },
  });

  return {
    bill: lockedBill,
    settlementPayment: finalPayment,
    remainingDue,
  };
}

/**
 * Records payment against an existing bill
 */
export async function recordPaymentAgainstBill(
  hospitalId: string,
  input: {
    billId: string;
    amount: number;
    splits: PaymentSplit[];
    counterId?: string | null;
    ledgerId?: string | null;
    remarks?: string | null;
  },
  actorId: string,
) {
  const bill = await prisma.bill.findFirstOrThrow({
    where: { id: input.billId, hospitalId },
  });

  return recordPaymentCore(
    hospitalId,
    {
      paymentType: 'receipt',
      encounterId: bill.encounterId,
      patientId: bill.patientId,
      billId: bill.id,
      amount: input.amount,
      splits: input.splits,
      counterId: input.counterId,
      ledgerId: input.ledgerId,
      remarks: input.remarks,
    },
    actorId,
  );
}

/**
 * Records a refund with reason and open cash ledger verification (Module 5e & Rule 6)
 */
export async function recordRefund(
  hospitalId: string,
  input: {
    billId?: string;
    encounterId?: string;
    patientId?: string;
    amount: number;
    mode: 'cash' | 'bank_transfer' | 'upi' | 'original_source';
    reason: string;
    counterId?: string;
    ledgerId?: string;
  },
  actorId: string,
) {
  const paymentSplit: PaymentSplit = {
    mode: input.mode === 'original_source' ? 'bank_transfer' : (input.mode as any),
    amount: input.amount,
    reference: `Refund: ${input.reason}`,
  };

  return recordPaymentCore(
    hospitalId,
    {
      paymentType: 'refund',
      encounterId: input.encounterId,
      patientId: input.patientId,
      billId: input.billId,
      amount: input.amount,
      splits: [paymentSplit],
      counterId: input.counterId,
      ledgerId: input.ledgerId,
      remarks: input.reason,
    },
    actorId,
  );
}

/**
 * Requests bill cancellation with approval gate
 */
export async function requestBillCancellation(
  hospitalId: string,
  billId: string,
  reason: string,
  actor: { sub: string; role: string; branchId?: string | null },
) {
  return requestBillCancellationCore(hospitalId, billId, reason, actor);
}

/**
 * Retrieves a single bill
 */
export async function getBillById(hospitalId: string, id: string) {
  return getBillByIdCore(hospitalId, id);
}

/**
 * Lists bills
 */
export async function listBills(hospitalId: string, query: any) {
  return listBillsCore(hospitalId, query);
}

/**
 * Formats printable bill / receipt data (Module 5)
 */
export async function getBillPrintData(hospitalId: string, billId: string) {
  const bill = await prisma.bill.findFirstOrThrow({
    where: { id: billId, hospitalId },
    include: {
      charges: true,
      payments: true,
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
          mobile: true,
          city: true,
        },
      },
      encounter: {
        select: {
          id: true,
          encounterNo: true,
          encounterType: true,
          doctorUser: { select: { name: true, employeeCode: true } },
          department: { select: { name: true } },
        },
      },
      counter: { select: { code: true, name: true } },
    },
  });

  const creator = bill.createdBy
    ? await prisma.user.findUnique({
        where: { id: bill.createdBy },
        select: { name: true, employeeCode: true },
      })
    : null;

  const hospital = await prisma.hospital.findUniqueOrThrow({
    where: { id: hospitalId },
    select: { name: true, phone: true, email: true, addressLine1: true, city: true, logoUrl: true },
  });

  return {
    hospital,
    bill: {
      id: bill.id,
      billNo: bill.billNo,
      billType: bill.billType,
      status: bill.status,
      locked: bill.locked,
      createdAt: bill.createdAt,
      totals: bill.totals,
      charges: bill.charges.map((c) => ({
        serviceCode: c.serviceCode,
        serviceName: c.serviceName,
        qty: c.qty,
        rate: Number(c.rate),
        gross: Number(c.gross),
        discount: Number(c.discount),
        net: Number(c.net),
      })),
      payments: bill.payments.map((p) => ({
        paymentNo: p.paymentNo,
        amount: Number(p.amount),
        cashAmount: Number(p.cashAmount),
        splits: p.splits,
        createdAt: p.createdAt,
      })),
      counter: bill.counter,
      billedBy: creator?.name,
    },
    patient: bill.patient,
    encounter: bill.encounter
      ? {
          id: bill.encounter.id,
          encounterNo: bill.encounter.encounterNo,
          encounterType: bill.encounter.encounterType,
          doctor: bill.encounter.doctorUser,
          department: bill.encounter.department,
        }
      : null,
    printedAt: new Date().toISOString(),
  };
}
