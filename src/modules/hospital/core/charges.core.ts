import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';

export interface PostChargeInput {
  encounterId: string;
  patientId: string;
  sourceType:
    | 'consultation'
    | 'lab'
    | 'radiology'
    | 'procedure'
    | 'bed_day'
    | 'nursing'
    | 'doctor_visit'
    | 'icu'
    | 'pharmacy'
    | 'ot'
    | 'surgery'
    | 'anaesthesia'
    | 'package'
    | 'consumable'
    | 'misc'
    | 'blood_bank';
  sourceId?: string | null;
  priceItemId?: string | null;
  serviceCode: string;
  serviceName: string;
  serviceDate?: string | null;
  qty?: number;
  rate: number;
  discount?: number;
  discountReason?: string | null;
  discountBy?: string | null;
  discountApprovalId?: string | null;
  couponId?: string | null;
  gstPercent?: number;
  payerShare?: number;
  patientShare?: number;
  nonPayable?: boolean;
  doctorUserId?: string | null;
}

/**
 * Posts a billing charge line item (universal billing ledger)
 * Enforces Rule 12: Aarogyasri/State scheme package items have patient_share = 0.
 */
export async function postChargeCore(
  hospitalId: string,
  input: PostChargeInput,
  actorId?: string,
) {
  const qty = input.qty ?? 1;
  const rate = Number(input.rate);
  const gross = Number((qty * rate).toFixed(2));
  const discount = Number((input.discount ?? 0).toFixed(2));
  const gstPercent = Number(input.gstPercent ?? 0);

  const taxable = Math.max(0, gross - discount);
  const net = Number((taxable * (1 + gstPercent / 100)).toFixed(2));

  // Determine payer and patient shares
  let payerShare = Number((input.payerShare ?? 0).toFixed(2));
  let patientShare = input.patientShare !== undefined ? Number(input.patientShare.toFixed(2)) : Number((net - payerShare).toFixed(2));

  // Verify encounter payer details for Rule 12 (Aarogyasri protection)
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
    select: { payer: true },
  });

  const payerType = ((encounter?.payer as any)?.type as string) || 'cash';
  const isScheme = payerType === 'aarogyasri' || payerType === 'scheme';

  if (isScheme && (input.sourceType === 'package' || !input.nonPayable)) {
    // Government package items: patient share is strictly 0 (Rule 12)
    patientShare = 0;
    payerShare = net;
  }

  const serviceDate = input.serviceDate ? new Date(input.serviceDate) : new Date();

  const charge = await prisma.charge.create({
    data: {
      hospitalId,
      encounterId: input.encounterId,
      patientId: input.patientId,
      sourceType: input.sourceType,
      sourceId: input.sourceId ?? null,
      priceItemId: input.priceItemId ?? null,
      serviceCode: input.serviceCode,
      serviceName: input.serviceName,
      serviceDate,
      qty,
      rate,
      gross,
      discount,
      discountReason: input.discountReason ?? null,
      discountBy: input.discountBy ?? actorId ?? null,
      discountApprovalId: input.discountApprovalId ?? null,
      couponId: input.couponId ?? null,
      gstPercent,
      net,
      payerShare,
      patientShare,
      nonPayable: input.nonPayable ?? false,
      doctorUserId: input.doctorUserId ?? null,
      status: 'unbilled',
      postedBy: actorId ?? null,
      postedAt: new Date(),
    },
  });

  await audit({
    userId: actorId ?? 'system',
    hospitalId,
    action: 'hospital.charge.posted',
    module: 'billing',
    entityId: charge.id,
    newValues: {
      serviceCode: charge.serviceCode,
      serviceName: charge.serviceName,
      net: charge.net,
      patientShare: charge.patientShare,
      payerShare: charge.payerShare,
    },
  });

  return charge;
}

/**
 * Lists charges for an encounter (running bill)
 */
export async function listChargesForEncounterCore(
  hospitalId: string,
  encounterId: string,
  status?: string,
) {
  const where: any = { hospitalId, encounterId };
  if (status && status !== 'all') {
    where.status = status;
  }

  return prisma.charge.findMany({
    where,
    orderBy: { postedAt: 'asc' },
    include: {
      doctorUser: { select: { id: true, name: true, employeeCode: true } },
    },
  });
}

/**
 * Cancels an unbilled charge line item
 */
export async function cancelChargeCore(
  hospitalId: string,
  chargeId: string,
  reason: string,
  actorId?: string,
) {
  const charge = await prisma.charge.findFirstOrThrow({
    where: { id: chargeId, hospitalId },
  });

  if (charge.status === 'billed') {
    throw Object.assign(new Error('Cannot cancel a charge that has already been billed'), {
      status: 400,
      code: 'CHARGE_ALREADY_BILLED',
    });
  }

  const updated = await prisma.charge.update({
    where: { id: chargeId },
    data: {
      status: 'cancelled',
      cancelReason: reason,
    },
  });

  await audit({
    userId: actorId ?? 'system',
    hospitalId,
    action: 'hospital.charge.cancelled',
    module: 'billing',
    entityId: chargeId,
    oldValues: { status: charge.status },
    newValues: { status: 'cancelled', reason },
  });

  return updated;
}
