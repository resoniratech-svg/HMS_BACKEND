import { prisma } from '../../../../db/prisma';
import { DecimalHelper } from '../../accounts/common/decimalHelper';

export interface ChargeToSplit {
  id?: string;
  serviceCode?: string;
  serviceName?: string;
  category?: string;
  sourceType?: string;
  qty: number;
  rate: number;
  gross: number;
  discount?: number;
  net: number;
}

export interface PayerSplitPolicy {
  coPayPercent?: number;
  roomRentCap?: number;
  proportionateDeduction?: boolean;
  exclusions?: string[];
  approvedAmount?: number;
}

export interface SplitResultItem {
  id?: string;
  serviceCode?: string;
  serviceName?: string;
  gross: number;
  discount: number;
  net: number;
  payerShare: number;
  patientShare: number;
  nonPayable: number;
  isNonPayable: boolean;
  proportionateDeduction: number;
  coPayAmount: number;
  notes?: string;
}

export interface PayerSplitSummary {
  gross: number;
  discount: number;
  net: number;
  totalNonPayable: number;
  totalProportionateDeduction: number;
  totalCoPay: number;
  payerShareBeforeCeiling: number;
  preAuthCeiling: number | null;
  excessOverPreAuth: number;
  finalPayerShare: number;
  finalPatientShare: number;
  items: SplitResultItem[];
}

/**
 * Shared Payer-Split Service
 * Computes insurance/scheme/corporate splits:
 * 1. Non-payable exclusions (gloves, consumables, administrative fees, etc.)
 * 2. Room rent cap & proportionate deduction on associated service charges
 * 3. Co-payment percentage
 * 4. Pre-auth approved ceiling cap
 */
export async function calculatePayerSplit(
  hospitalId: string,
  charges: ChargeToSplit[],
  payerContext: {
    payerPartyId?: string;
    policy?: PayerSplitPolicy;
    preAuthApprovedAmount?: number;
  }
): Promise<PayerSplitSummary> {
  // 1. Fetch party attributes if payerPartyId provided
  let partyExclusions: string[] = [];
  let partyCoPay = 0;
  let partyRoomRentCap: number | null = null;
  let partyProportionate = false;

  if (payerContext.payerPartyId) {
    const party = await prisma.party.findUnique({
      where: { id: payerContext.payerPartyId },
    });
    if (party) {
      const attrs = (party.attributes as Record<string, any>) || {};
      if (Array.isArray(attrs.non_payable)) partyExclusions = attrs.non_payable;
      if (typeof attrs.co_pay_percent === 'number') partyCoPay = attrs.co_pay_percent;
      if (typeof attrs.room_rent_cap === 'number') partyRoomRentCap = attrs.room_rent_cap;
      if (typeof attrs.proportionate_deduction === 'boolean') partyProportionate = attrs.proportionate_deduction;
    }
  }

  // Overlay with case policy if specified
  const policy = payerContext.policy || {};
  const coPayPercent = policy.coPayPercent ?? partyCoPay ?? 0;
  const roomRentCap = policy.roomRentCap ?? partyRoomRentCap ?? null;
  const proportionateDeduction = policy.proportionateDeduction ?? partyProportionate ?? false;
  const nonPayablesList = Array.from(
    new Set([...partyExclusions, ...(policy.exclusions || [])].map((s) => s.toLowerCase().trim()))
  );
  const preAuthCeiling =
    payerContext.preAuthApprovedAmount !== undefined
      ? payerContext.preAuthApprovedAmount
      : policy.approvedAmount !== undefined
      ? policy.approvedAmount
      : null;

  // 2. Identify room rent daily rate to compute proportionate deduction ratio
  let actualDailyRoomRent = 0;
  for (const c of charges) {
    const isRoomRent =
      c.sourceType === 'bed' ||
      c.sourceType === 'bed_stay' ||
      c.sourceType === 'bed_day' ||
      (c.serviceCode && c.serviceCode.toLowerCase().includes('bed')) ||
      (c.serviceName && c.serviceName.toLowerCase().includes('room rent')) ||
      (c.category && c.category.toLowerCase().includes('room'));

    if (isRoomRent && c.rate > actualDailyRoomRent) {
      actualDailyRoomRent = c.rate;
    }
  }

  let deductionRatio = 1.0;
  let isRoomRentBreached = false;

  if (roomRentCap && actualDailyRoomRent > roomRentCap && actualDailyRoomRent > 0) {
    deductionRatio = roomRentCap / actualDailyRoomRent;
    isRoomRentBreached = true;
  }

  // Associated service categories subject to proportionate deduction
  const associatedTypes = [
    'bed',
    'bed_stay',
    'bed_day',
    'consultation',
    'doctor_visit',
    'nursing',
    'ot',
    'surgeon',
    'anesthesia',
    'anaesthesia',
    'surgery',
  ];

  const items: SplitResultItem[] = [];
  let totalGross = 0;
  let totalDiscount = 0;
  let totalNet = 0;
  let totalNonPayable = 0;
  let totalProportionate = 0;
  let totalCoPay = 0;
  let totalEligiblePayer = 0;
  let totalPatientBase = 0;

  for (const c of charges) {
    const gross = c.gross;
    const discount = c.discount || 0;
    const net = c.net;

    totalGross = DecimalHelper.toNumber(DecimalHelper.add(totalGross, gross));
    totalDiscount = DecimalHelper.toNumber(DecimalHelper.add(totalDiscount, discount));
    totalNet = DecimalHelper.toNumber(DecimalHelper.add(totalNet, net));

    // A. Check Non-payable
    const code = (c.serviceCode || '').toLowerCase();
    const name = (c.serviceName || '').toLowerCase();
    const cat = (c.category || '').toLowerCase();
    const src = (c.sourceType || '').toLowerCase();

    const isNonPayable = nonPayablesList.some(
      (ex) => code.includes(ex) || name.includes(ex) || cat.includes(ex) || src.includes(ex)
    );

    if (isNonPayable) {
      totalNonPayable = DecimalHelper.toNumber(DecimalHelper.add(totalNonPayable, net));
      totalPatientBase = DecimalHelper.toNumber(DecimalHelper.add(totalPatientBase, net));
      items.push({
        id: c.id,
        serviceCode: c.serviceCode,
        serviceName: c.serviceName,
        gross,
        discount,
        net,
        payerShare: 0,
        patientShare: net,
        nonPayable: net,
        isNonPayable: true,
        proportionateDeduction: 0,
        coPayAmount: 0,
        notes: 'Non-payable item per payer policy exclusions',
      });
      continue;
    }

    // B. Check Proportionate Deduction
    let eligibleNet = net;
    let propDeductionAmt = 0;

    const isAssociated =
      associatedTypes.includes(src) ||
      associatedTypes.includes(cat) ||
      name.includes('visit') ||
      name.includes('nursing') ||
      name.includes('ot') ||
      name.includes('room');

    if (proportionateDeduction && isRoomRentBreached && isAssociated) {
      const allowed = DecimalHelper.toNumber(DecimalHelper.mul(net, deductionRatio));
      propDeductionAmt = DecimalHelper.toNumber(DecimalHelper.sub(net, allowed));
      eligibleNet = allowed;
      totalProportionate = DecimalHelper.toNumber(DecimalHelper.add(totalProportionate, propDeductionAmt));
    }

    // C. Check Co-Pay on eligible amount
    let coPayAmt = 0;
    let payerPart = eligibleNet;
    if (coPayPercent > 0) {
      coPayAmt = DecimalHelper.toNumber(DecimalHelper.mul(eligibleNet, coPayPercent / 100));
      payerPart = DecimalHelper.toNumber(DecimalHelper.sub(eligibleNet, coPayAmt));
      totalCoPay = DecimalHelper.toNumber(DecimalHelper.add(totalCoPay, coPayAmt));
    }

    const patientPart = DecimalHelper.toNumber(
      DecimalHelper.add(propDeductionAmt, coPayAmt)
    );

    totalEligiblePayer = DecimalHelper.toNumber(DecimalHelper.add(totalEligiblePayer, payerPart));
    totalPatientBase = DecimalHelper.toNumber(DecimalHelper.add(totalPatientBase, patientPart));

    items.push({
      id: c.id,
      serviceCode: c.serviceCode,
      serviceName: c.serviceName,
      gross,
      discount,
      net,
      payerShare: payerPart,
      patientShare: patientPart,
      nonPayable: 0,
      isNonPayable: false,
      proportionateDeduction: propDeductionAmt,
      coPayAmount: coPayAmt,
      notes: propDeductionAmt > 0 ? `Proportionate deduction applied (${(deductionRatio * 100).toFixed(1)}%)` : undefined,
    });
  }

  // D. Pre-Auth Ceiling Cap
  let finalPayerShare = totalEligiblePayer;
  let finalPatientShare = totalPatientBase;
  let excessOverPreAuth = 0;

  if (preAuthCeiling !== null && totalEligiblePayer > preAuthCeiling) {
    excessOverPreAuth = DecimalHelper.toNumber(DecimalHelper.sub(totalEligiblePayer, preAuthCeiling));
    finalPayerShare = preAuthCeiling;
    finalPatientShare = DecimalHelper.toNumber(DecimalHelper.add(totalPatientBase, excessOverPreAuth));
  }

  return {
    gross: totalGross,
    discount: totalDiscount,
    net: totalNet,
    totalNonPayable,
    totalProportionateDeduction: totalProportionate,
    totalCoPay,
    payerShareBeforeCeiling: totalEligiblePayer,
    preAuthCeiling,
    excessOverPreAuth,
    finalPayerShare,
    finalPatientShare,
    items,
  };
}

/**
 * Persists calculated payer/patient shares back to charge records in PostgreSQL.
 */
export async function applyPayerSplitToCharges(
  hospitalId: string,
  encounterId: string,
  payerContext: {
    payerPartyId?: string;
    policy?: PayerSplitPolicy;
    preAuthApprovedAmount?: number;
  }
) {
  const charges = await prisma.charge.findMany({
    where: { hospitalId, encounterId, status: { in: ['unbilled', 'billed'] } },
  });

  const summary = await calculatePayerSplit(
    hospitalId,
    charges.map((c) => ({
      id: c.id,
      serviceCode: c.serviceCode,
      serviceName: c.serviceName,
      category: c.sourceType,
      sourceType: c.sourceType,
      qty: Number(c.qty),
      rate: Number(c.rate),
      gross: Number(c.gross),
      discount: Number(c.discount || 0),
      net: Number(c.net),
    })),
    payerContext
  );

  // Update each charge in transaction
  await prisma.$transaction(
    summary.items.map((item) =>
      prisma.charge.update({
        where: { id: item.id },
        data: {
          payerShare: item.payerShare,
          patientShare: item.patientShare,
          nonPayable: item.isNonPayable,
        },
      })
    )
  );

  return summary;
}
