import { z } from 'zod';

// ─── Parties Schemas ────────────────────────────────────────────────────────

export const PARTY_TYPES = [
  'corporate',
  'insurer',
  'tpa',
  'scheme',
  'supplier',
  'referral_partner',
  'lab_partner',
  'reading_partner',
] as const;

export const PartyContactSchema = z.object({
  contact_person: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().optional(),
}).passthrough();

export const CreatePartySchema = z.object({
  partyType: z.enum(PARTY_TYPES),
  code: z.string().trim().min(2).max(30).regex(/^[A-Za-z0-9_-]+$/, 'Alphanumeric, dash or underscore only'),
  name: z.string().trim().min(2).max(150),
  gstin: z.string().trim().max(15).optional().nullable(),
  contact: PartyContactSchema.default({}),
  attributes: z.record(z.string(), z.unknown()).default({}),
});

export const UpdatePartySchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  gstin: z.string().trim().max(15).optional().nullable(),
  contact: PartyContactSchema.optional(),
  attributes: z.record(z.string(), z.unknown()).optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

export const QueryPartiesSchema = z.object({
  partyType: z.enum(PARTY_TYPES).optional(),
  search: z.string().optional(),
  status: z.enum(['active', 'inactive']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// ─── Price Items Schemas ────────────────────────────────────────────────────

export const PRICE_TYPES = [
  'consultation',
  'opd_service',
  'procedure',
  'bed_charge',
  'nursing_charge',
  'doctor_visit',
  'icu_charge',
  'daycare_charge',
  'surgery_fee',
  'assistant_fee',
  'anaesthesia_fee',
  'ot_charge',
  'recovery_charge',
  'package',
  'lab_test',
  'lab_panel',
  'home_collection',
  'urgent_surcharge',
  'radiology',
  'contrast_charge',
] as const;

export const CreatePriceItemSchema = z.object({
  priceType: z.enum(PRICE_TYPES),
  itemCode: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9_-]+$/, 'Alphanumeric, dash or underscore only'),
  name: z.string().trim().min(2).max(200),
  departmentId: z.string().uuid().optional().nullable(),
  doctorUserId: z.string().uuid().optional().nullable(),
  bedTypeCode: z.string().max(30).optional().nullable(),
  partyId: z.string().uuid().optional().nullable(),
  amount: z.number().min(0, 'Amount cannot be negative'),
  gstPercent: z.number().min(0).max(100).default(0),
  attributes: z.record(z.string(), z.unknown()).default({}),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required'),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required').optional().nullable(),
});

export const CreatePriceVersionSchema = z.object({
  priceItemId: z.string().uuid(),
  amount: z.number().min(0, 'Amount cannot be negative'),
  gstPercent: z.number().min(0).max(100).optional(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required'),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required').optional().nullable(),
  attributes: z.record(z.string(), z.unknown()).optional(),
  reason: z.string().trim().optional(),
});

export const CreatePriceVersionForIdSchema = z.object({
  amount: z.number().min(0, 'Amount cannot be negative'),
  gstPercent: z.number().min(0).max(100).optional(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required'),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required').optional().nullable(),
  attributes: z.record(z.string(), z.unknown()).optional(),
  reason: z.string().trim().optional(),
});

export const UpdatePriceItemSchema = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  departmentId: z.string().uuid().optional().nullable(),
  doctorUserId: z.string().uuid().optional().nullable(),
  bedTypeCode: z.string().max(30).optional().nullable(),
  amount: z.number().min(0).optional(),
  gstPercent: z.number().min(0).max(100).optional(),
  attributes: z.record(z.string(), z.unknown()).optional(),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  status: z.enum(['active', 'inactive']).optional(),
});

export const QueryPriceItemsSchema = z.object({
  priceType: z.enum(PRICE_TYPES).optional(),
  search: z.string().optional(),
  departmentId: z.string().uuid().optional(),
  doctorUserId: z.string().uuid().optional(),
  partyId: z.string().uuid().optional(),
  bedTypeCode: z.string().optional(),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const QueryPriceVersionsSchema = z.object({
  itemCode: z.string().min(1),
  partyId: z.string().uuid().optional().nullable(),
  doctorUserId: z.string().uuid().optional().nullable(),
});

// ─── Pricing Rules Schemas ──────────────────────────────────────────────────

export const CreatePricingRuleSchema = z.preprocess(
  (val: any) => {
    if (!val || typeof val !== 'object') return val;
    const raw = { ...val };

    let subjectType = raw.subjectType;
    let subjectId = raw.subjectId;

    if (!subjectType) {
      if (raw.conditions?.party_type) {
        subjectType = 'partner_type';
        subjectId = subjectId ?? String(raw.conditions.party_type);
      } else if (raw.actions?.department_attribution || raw.conditions?.department) {
        subjectType = 'department';
        subjectId = subjectId ?? String(raw.actions?.department_attribution || raw.conditions?.department);
      } else if (raw.ruleType === 'attribution') {
        subjectType = 'department';
        subjectId = subjectId ?? 'c0000000-0000-4000-8000-000000000901';
      } else {
        subjectType = 'hospital';
      }
    }

    let params = raw.params;
    if (!params || typeof params !== 'object') {
      params = {
        ...(raw.name ? { name: raw.name } : {}),
        ...(raw.description ? { description: raw.description } : {}),
        ...(raw.conditions && typeof raw.conditions === 'object' ? raw.conditions : {}),
        ...(raw.actions && typeof raw.actions === 'object' ? raw.actions : {}),
        ...(raw.priority !== undefined ? { priority: raw.priority } : {}),
        ...(raw.status ? { status: raw.status } : {}),
        conditions: raw.conditions,
        actions: raw.actions,
      };
    }

    let effectiveFrom = raw.effectiveFrom;
    if (!effectiveFrom) {
      effectiveFrom = new Date().toISOString().slice(0, 10);
    } else if (typeof effectiveFrom === 'string' && effectiveFrom.includes('T')) {
      effectiveFrom = effectiveFrom.slice(0, 10);
    }

    let effectiveTo = raw.effectiveTo;
    if (typeof effectiveTo === 'string' && effectiveTo.includes('T')) {
      effectiveTo = effectiveTo.slice(0, 10);
    }

    return {
      ...raw,
      subjectType,
      subjectId,
      params,
      effectiveFrom,
      effectiveTo,
    };
  },
  z.object({
    ruleType: z.enum([
      'discount_limit',
      'doctor_payout',
      'referral_commission',
      'pharmacy_pricing',
      'attribution',
    ]),
    subjectType: z.enum(['hospital', 'role', 'user', 'partner_type', 'partner', 'department']),
    subjectId: z.string().max(60).optional().nullable(),
    params: z.record(z.string(), z.unknown()),
    effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  })
);

export const QueryPricingRulesSchema = z.object({
  ruleType: z.string().optional(),
  subjectType: z.string().optional(),
  status: z.enum(['active', 'inactive']).optional(),
});
