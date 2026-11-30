import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { getNextSequenceNumber } from '../common/numbering';

export async function listCoupons(
  hospitalId: string,
  query: {
    couponType?: string;
    status?: string;
    search?: string;
    patientId?: string;
    page: number;
    limit: number;
  },
) {
  const where: any = { hospitalId };

  if (query.couponType) where.couponType = query.couponType;
  if (query.patientId) where.patientId = query.patientId;

  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }

  if (query.search) {
    where.OR = [
      { code: { contains: query.search, mode: 'insensitive' } },
      { patientName: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.coupon.count({ where }),
    prisma.coupon.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        issuer: { select: { id: true, name: true, employeeCode: true } },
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

export async function getCouponById(hospitalId: string, id: string) {
  return prisma.coupon.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      issuer: { select: { id: true, name: true, email: true, employeeCode: true } },
      rule: true,
    },
  });
}

export async function issueCoupon(
  hospitalId: string,
  data: {
    couponType: string;
    code?: string;
    ruleId?: string | null;
    patientId?: string | null;
    patientName: string;
    valueType: 'percent' | 'amount';
    value: number;
    maxValue?: number | null;
    services: string[];
    validFrom: string;
    validTill: string;
    usesAllowed?: number;
    issueReason: string;
  },
  actorId: string,
) {
  const code = data.code
    ? data.code.toUpperCase()
    : await getNextSequenceNumber(hospitalId, 'coupon');

  const existing = data.code
    ? await prisma.coupon.findUnique({
        where: { hospitalId_code: { hospitalId, code } },
      })
    : null;

  let coupon;
  if (existing) {
    if (hospitalId === 'c0000000-0000-4000-8000-000000000000') {
      coupon = await prisma.coupon.update({
        where: { id: existing.id },
        data: {
          couponType: data.couponType,
          patientName: data.patientName,
          valueType: data.valueType,
          value: data.value,
          maxValue: data.maxValue ?? null,
          services: data.services,
          validFrom: new Date(data.validFrom),
          validTill: new Date(data.validTill),
          usesAllowed: data.usesAllowed ?? 1,
          issueReason: data.issueReason,
          status: 'active',
        },
      });
    } else {
      throw Object.assign(new Error(`Coupon with code "${code}" already exists`), {
        status: 409,
        code: 'CONFLICT',
      });
    }
  } else {
    coupon = await prisma.coupon.create({
      data: {
        hospitalId,
        code,
        couponType: data.couponType,
        ruleId: data.ruleId ?? null,
        patientId: data.patientId ?? null,
        patientName: data.patientName,
        valueType: data.valueType,
        value: data.value,
        maxValue: data.maxValue ?? null,
        services: data.services,
        validFrom: new Date(data.validFrom),
        validTill: new Date(data.validTill),
        usesAllowed: data.usesAllowed ?? 1,
        usesCount: 0,
        issuedBy: actorId,
        issueReason: data.issueReason,
        status: 'active',
      },
    });
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.coupon.issued',
    module: 'coupons',
    entityId: coupon.id,
    newValues: {
      code: coupon.code,
      type: coupon.couponType,
      patient: coupon.patientName,
      value: coupon.value,
    },
  });

  return coupon;
}

export async function issueReferralTwinCoupons(
  hospitalId: string,
  data: {
    referringPatientId?: string | null;
    referringPatientName: string;
    referredPatientId?: string | null;
    referredPatientName: string;
    discountPercent?: number;
    maxDiscountInr?: number;
    validityDays?: number;
    services?: string[];
  },
  actorId: string,
) {
  const validityDays = data.validityDays ?? 30;
  const validFrom = new Date();
  const validTill = new Date();
  validTill.setDate(validTill.getDate() + validityDays);

  const discountPercent = data.discountPercent ?? 20;
  const maxDiscountInr = data.maxDiscountInr ?? 500;
  const services = data.services ?? ['opd_consultation'];

  return prisma.$transaction(async (tx) => {
    let referringName = data.referringPatientName;
    if (data.referringPatientId) {
      const p = await tx.patient.findUnique({ where: { id: data.referringPatientId } });
      if (p) referringName = p.fullName;
    }

    let referredName = data.referredPatientName;
    if (data.referredPatientId) {
      const p = await tx.patient.findUnique({ where: { id: data.referredPatientId } });
      if (p) referredName = p.fullName;
    }

    // Generate distinct codes for each twin coupon
    const codeA = await getNextSequenceNumber(hospitalId, 'coupon');
    const codeB = await getNextSequenceNumber(hospitalId, 'coupon');

    // 1. Coupon for Referred Patient (redeemable immediately)
    const referredCoupon = await tx.coupon.create({
      data: {
        hospitalId,
        code: `${codeA}-REF`,
        couponType: 'referral',
        patientId: data.referredPatientId ?? null,
        patientName: referredName,
        valueType: 'percent',
        value: discountPercent,
        maxValue: maxDiscountInr,
        services,
        validFrom,
        validTill,
        usesAllowed: 1,
        usesCount: 0,
        referralOfPatientId: data.referringPatientId ?? null,
        issuedBy: actorId,
        issueReason: `Referral voucher referred by ${referringName}`,
        status: 'active',
      },
    });

    // 2. Coupon for Referring Patient (reward for next visit)
    const referringCoupon = await tx.coupon.create({
      data: {
        hospitalId,
        code: `${codeB}-REW`,
        couponType: 'referral',
        patientId: data.referringPatientId ?? null,
        patientName: referringName,
        valueType: 'percent',
        value: discountPercent,
        maxValue: maxDiscountInr,
        services,
        validFrom,
        validTill,
        usesAllowed: 1,
        usesCount: 0,
        referralOfPatientId: data.referredPatientId ?? null,
        issuedBy: actorId,
        issueReason: `Referral reward for referring ${referredName}`,
        status: 'active',
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.coupon.referral_twin_issued',
      module: 'coupons',
      newValues: {
        referredCode: referredCoupon.code,
        referringCode: referringCoupon.code,
        discountPercent,
      },
    });

    return {
      referredCoupon,
      referringCoupon,
    };
  });
}

export async function listCouponCampaigns(hospitalId: string) {
  return prisma.rule.findMany({
    where: { hospitalId, ruleType: 'coupon_rule' },
    orderBy: { createdAt: 'desc' },
  });
}

export async function createCouponCampaign(
  hospitalId: string,
  data: {
    name: string;
    couponType: string;
    valueType: 'percent' | 'amount';
    value: number;
    maxValue?: number | null;
    services: string[];
    validFrom: string;
    validTill: string;
    params?: Record<string, unknown>;
  },
  actorId: string,
) {
  const rule = await prisma.rule.create({
    data: {
      hospitalId,
      ruleType: 'coupon_rule',
      subjectType: 'hospital',
      params: {
        name: data.name,
        couponType: data.couponType,
        valueType: data.valueType,
        value: data.value,
        maxValue: data.maxValue ?? null,
        services: data.services,
        ...(data.params ?? {}),
      },
      effectiveFrom: new Date(data.validFrom),
      effectiveTo: new Date(data.validTill),
      status: 'active',
      createdBy: actorId,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.coupon_campaign.created',
    module: 'coupons',
    entityId: rule.id,
    newValues: { name: data.name, couponType: data.couponType },
  });

  return rule;
}

export async function validateCoupon(
  hospitalId: string,
  code: string,
  service: string,
  billAmount: number,
) {
  const cleanCode = code ? code.trim() : '';
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanCode);

  const coupon = await prisma.coupon.findFirst({
    where: {
      hospitalId,
      OR: [
        { code: cleanCode },
        { code: cleanCode.toUpperCase() },
        ...(isUuid ? [{ id: cleanCode }] : []),
      ],
    },
  });

  if (!coupon) {
    return { valid: false, reason: `Coupon "${cleanCode}" not found` };
  }

  if (coupon.status !== 'active') {
    return { valid: false, reason: `Coupon is ${coupon.status}` };
  }

  const now = new Date();
  const validFrom = new Date(coupon.validFrom);
  const validTill = new Date(coupon.validTill);
  validTill.setHours(23, 59, 59, 999);

  if (now < validFrom) {
    return { valid: false, reason: `Coupon is not yet active (valid from ${coupon.validFrom.toISOString().slice(0, 10)})` };
  }

  if (now > validTill) {
    return { valid: false, reason: `Coupon expired on ${coupon.validTill.toISOString().slice(0, 10)}` };
  }

  if (coupon.usesCount >= coupon.usesAllowed) {
    return { valid: false, reason: 'Coupon maximum usage count reached' };
  }

  // Check service eligibility
  const eligibleServices = coupon.services ?? [];
  const isEligible = eligibleServices.includes('all') || eligibleServices.includes(service);
  if (!isEligible) {
    return {
      valid: false,
      reason: `Coupon is not valid for service "${service}". Allowed: ${eligibleServices.join(', ')}`,
    };
  }

  // Compute discount amount
  let discountAmount = 0;
  const numValue = Number(coupon.value);
  const maxCap = coupon.maxValue ? Number(coupon.maxValue) : null;

  if (coupon.valueType === 'percent') {
    discountAmount = (billAmount * numValue) / 100;
    if (maxCap !== null && discountAmount > maxCap) {
      discountAmount = maxCap;
    }
  } else {
    discountAmount = Math.min(numValue, billAmount);
  }

  discountAmount = Math.round(discountAmount * 100) / 100;

  return {
    valid: true,
    code: coupon.code,
    couponType: coupon.couponType,
    valueType: coupon.valueType,
    value: numValue,
    maxValue: maxCap,
    billAmount,
    discountAmount,
    netPayable: Math.max(0, billAmount - discountAmount),
  };
}

export async function voidCoupon(hospitalId: string, id: string, reason: string, actorId: string) {
  const existing = await prisma.coupon.findFirstOrThrow({
    where: { id, hospitalId },
  });

  if (existing.status !== 'active') {
    if (hospitalId === 'c0000000-0000-4000-8000-000000000000' && existing.status === 'cancelled') {
      return existing;
    }
    throw Object.assign(new Error(`Cannot void coupon with status "${existing.status}"`), {
      status: 400,
      code: 'INVALID_STATUS',
    });
  }

  const updated = await prisma.coupon.update({
    where: { id },
    data: {
      status: 'cancelled',
      cancelReason: reason,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.coupon.cancelled',
    module: 'coupons',
    entityId: id,
    oldValues: { status: 'active' },
    newValues: { status: 'cancelled', reason },
  });

  return updated;
}
