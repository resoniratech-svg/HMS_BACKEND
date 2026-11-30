import { z } from 'zod';

export const COUPON_TYPES = [
  'referral',
  'goodwill',
  'camp',
  'corporate',
  'festival',
] as const;

export const IssueCouponSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const patientName = val.patientName ?? val.campaignName ?? 'General Public';

    let couponType = val.couponType;
    if (!couponType || !COUPON_TYPES.includes(couponType) || couponType === 'discount') {
      const lower = String(val.campaignName || val.issueReason || '').toLowerCase();
      if (lower.includes('camp')) couponType = 'camp';
      else if (lower.includes('festival') || lower.includes('diwali') || lower.includes('eid')) couponType = 'festival';
      else if (lower.includes('corp')) couponType = 'corporate';
      else if (lower.includes('ref')) couponType = 'referral';
      else couponType = 'goodwill';
    }

    let valueType = val.valueType;
    if (!valueType) {
      if (val.discountType === 'percentage' || val.discountType === 'percent') {
        valueType = 'percent';
      } else if (val.discountType === 'flat' || val.discountType === 'amount') {
        valueType = 'amount';
      } else {
        valueType = 'percent';
      }
    }

    const value = val.value !== undefined ? Number(val.value) : (val.discountValue !== undefined ? Number(val.discountValue) : 0);
    const maxValue = val.maxValue !== undefined ? Number(val.maxValue) : (val.maxDiscountAmount !== undefined ? Number(val.maxDiscountAmount) : null);

    let validFrom = val.validFrom;
    if (typeof validFrom === 'string' && validFrom.length >= 10) {
      validFrom = validFrom.slice(0, 10);
    }

    let validTill = val.validTill ?? val.validTo ?? val.valid_to;
    if (typeof validTill === 'string' && validTill.length >= 10) {
      validTill = validTill.slice(0, 10);
    }

    const services = val.services ?? val.serviceCategories ?? ['all'];
    const usesAllowed = val.usesAllowed !== undefined ? Number(val.usesAllowed) : 1;
    const issueReason = val.issueReason ?? val.description ?? 'Marketing Campaign Voucher';
    const patientId = val.patientId ?? val.assignedPatientId ?? null;

    return {
      ...val,
      patientName,
      couponType,
      valueType,
      value,
      maxValue,
      validFrom,
      validTill,
      services,
      usesAllowed,
      issueReason,
      patientId,
    };
  }
  return val;
}, z.object({
  couponType: z.enum(COUPON_TYPES),
  code: z.string().trim().min(3).max(20).regex(/^[A-Za-z0-9_-]+$/).optional(),
  ruleId: z.string().uuid().optional().nullable(),
  patientId: z.string().uuid().optional().nullable(),
  patientName: z.string().trim().min(2).max(120),
  valueType: z.enum(['percent', 'amount']),
  value: z.number().min(0.01),
  maxValue: z.number().min(0).optional().nullable(),
  services: z.array(z.string()).min(1).default(['all']),
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required'),
  validTill: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required'),
  usesAllowed: z.number().int().min(1).max(10000).default(1),
  issueReason: z.string().trim().min(3),
}));

export const IssueReferralTwinCouponsSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const referringPatientName = val.referringPatientName ?? (val.referringPatientId ? `Patient ${String(val.referringPatientId).slice(-4)}` : 'Referring Patient');
    const referredPatientName = val.referredPatientName ?? (val.referredPatientId ? `Patient ${String(val.referredPatientId).slice(-4)}` : 'Referred Patient');

    let discountPercent = 20;
    let maxDiscountInr = val.maxDiscountInr !== undefined ? Number(val.maxDiscountInr) : (val.maxDiscountAmount !== undefined ? Number(val.maxDiscountAmount) : 500);

    if (val.discountPercent !== undefined) {
      discountPercent = Number(val.discountPercent);
    } else if (val.discountValue !== undefined) {
      const valNum = Number(val.discountValue);
      if (valNum <= 100) {
        discountPercent = valNum;
      } else {
        // e.g. ₹250 flat discount value -> treat as maxDiscountInr
        maxDiscountInr = valNum;
        discountPercent = 20;
      }
    }

    const validityDays = val.validityDays !== undefined
      ? Number(val.validityDays)
      : (val.validDays !== undefined ? Number(val.validDays) : 30);

    return {
      ...val,
      referringPatientName,
      referredPatientName,
      discountPercent,
      maxDiscountInr,
      validityDays,
    };
  }
  return val;
}, z.object({
  referringPatientId: z.string().uuid().optional().nullable(),
  referringPatientName: z.string().trim().min(2).max(120),
  referredPatientId: z.string().uuid().optional().nullable(),
  referredPatientName: z.string().trim().min(2).max(120),
  discountPercent: z.number().min(1).max(100).default(20),
  maxDiscountInr: z.number().min(0).default(500),
  validityDays: z.number().int().min(1).max(365).default(30),
  services: z.array(z.string()).default(['opd_consultation']),
}));

export const CreateCouponCampaignSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const name = val.name ?? val.campaignName;
    let couponType = val.couponType;
    if (!couponType) {
      const lower = String(name || '').toLowerCase();
      if (lower.includes('camp')) couponType = 'camp';
      else if (lower.includes('festival') || lower.includes('diwali') || lower.includes('eid')) couponType = 'festival';
      else if (lower.includes('corp')) couponType = 'corporate';
      else if (lower.includes('ref')) couponType = 'referral';
      else couponType = 'goodwill';
    }

    let valueType = val.valueType;
    if (!valueType) {
      if (val.discountType === 'percentage' || val.discountType === 'percent') {
        valueType = 'percent';
      } else if (val.discountType === 'flat' || val.discountType === 'amount') {
        valueType = 'amount';
      } else {
        valueType = 'percent';
      }
    }

    const value = val.value !== undefined ? Number(val.value) : (val.discountValue !== undefined ? Number(val.discountValue) : undefined);
    const maxValue = val.maxValue !== undefined ? Number(val.maxValue) : (val.maxDiscountAmount !== undefined ? Number(val.maxDiscountAmount) : null);

    let validFrom = val.validFrom;
    if (typeof validFrom === 'string' && validFrom.length >= 10) {
      validFrom = validFrom.slice(0, 10);
    }

    let validTill = val.validTill ?? val.validTo ?? val.valid_to;
    if (typeof validTill === 'string' && validTill.length >= 10) {
      validTill = validTill.slice(0, 10);
    }

    const services = val.services ?? val.serviceCategories ?? ['all'];

    const params = {
      ...(val.params || {}),
      ...(val.description ? { description: val.description } : {}),
      ...(val.usesAllowed !== undefined ? { usesAllowed: val.usesAllowed } : {}),
      ...(val.isSingleUsePerPatient !== undefined ? { isSingleUsePerPatient: val.isSingleUsePerPatient } : {}),
      ...(val.minBillAmount !== undefined ? { minBillAmount: val.minBillAmount } : {}),
    };

    return {
      ...val,
      name,
      couponType,
      valueType,
      value,
      maxValue,
      services,
      validFrom,
      validTill,
      params,
    };
  }
  return val;
}, z.object({
  name: z.string().trim().min(2).max(100),
  couponType: z.enum(COUPON_TYPES),
  valueType: z.enum(['percent', 'amount']),
  value: z.number().min(0.01),
  maxValue: z.number().min(0).optional().nullable(),
  services: z.array(z.string()).min(1).default(['all']),
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  validTill: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  params: z.record(z.string(), z.unknown()).default({}),
}));

export const ValidateCouponSchema = z.object({
  code: z.string().trim().min(1),
  service: z.string().trim().min(1),
  billAmount: z.number().min(0),
});

export const VoidCouponSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      reason: val.reason ?? val.voidReason ?? val.cancelReason,
    };
  }
  return val;
}, z.object({
  reason: z.string().trim().min(3, 'Cancellation reason required'),
  voidReason: z.string().optional(),
  cancelReason: z.string().optional(),
}));

export const QueryCouponsSchema = z.object({
  couponType: z.enum(COUPON_TYPES).optional(),
  status: z.enum(['active', 'used', 'expired', 'cancelled', 'all']).default('all'),
  search: z.string().optional(),
  patientId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
