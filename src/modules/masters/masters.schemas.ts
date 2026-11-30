import { z } from 'zod';
import { MASTER_TYPES } from '../../config/constants';

const yesNoBool = z.preprocess((v) => {
  if (typeof v === 'string') {
    const t = v.trim().toLowerCase();
    if (['yes', 'y', 'true', '1'].includes(t)) return true;
    if (['no', 'n', 'false', '0'].includes(t)) return false;
  }
  return v;
}, z.boolean());

// Per-type data schemas
export const diagnosisDataSchema = z.object({
  category: z.string().optional(),
  chapter: z.string().optional(),
});

// Section 6: dosage_form must be a dosage_form master code (checked in the service); composition_text
// is printed on prescriptions. `composition` (earlier field) is read as composition_text.
export const drugDataSchema = z.object({
  brand_names: z.array(z.string()).optional(),
  strength: z.string().optional(),
  composition_text: z.string().max(500).optional(),
  dosage_form: z.string().trim().toUpperCase().optional(),
  route: z.string().optional(),
  schedule: z.enum(['H', 'H1', 'X', 'G', 'S', 'OTC', 'none']).optional(),
  manufacturer: z.string().optional(),
  pack_size: z.string().optional(),
  is_cosmetic: yesNoBool.optional().default(false),
  prescription_required: yesNoBool.optional().default(true),
  hsn_code: z.string().optional(),
  gst_percent: z.number().min(0).max(100).optional(),
}).passthrough();

export const labTestDataSchema = z.object({
  department: z.string().optional(),
  sample_type: z.string().optional(),
  container: z.string().optional(),
  unit: z.string().optional(),
  normal_range_text: z.string().optional(),
  method: z.string().optional(),
});

export const radiologyDataSchema = z.object({
  modality: z.enum(['X-ray', 'CT', 'MRI', 'USG', 'Mammography']).optional(),
  body_part: z.string().optional(),
  contrast_required: z.enum(['yes', 'no']).optional(),
  preparation_instructions: z.string().optional(),
});

export const specialityDataSchema = z.object({
  description: z.string().optional(),
});

export const departmentDataSchema = z.object({
  type: z.enum(['clinical', 'diagnostic', 'support']).optional(),
});

// Section 6 fields first; the fields after them are from the earlier model and stay optional so
// existing rows remain valid
export const ANAESTHESIA_TYPES = ['GA', 'spinal', 'local', 'none'] as const;
export const procedureDataSchema = z.object({
  speciality: z.string().optional(),
  typical_duration_minutes: z.coerce.number().int().min(0).optional(),
  anaesthesia_type: z.preprocess((v) => {
    if (typeof v !== 'string') return v;
    const t = v.trim().toLowerCase();
    return t === 'ga' || t === 'general' ? 'GA' : t;
  }, z.enum(ANAESTHESIA_TYPES)).optional(),
  is_surgery: yesNoBool.optional(),
  department: z.string().optional(),
  consent_required: z.enum(['yes', 'no']).optional(),
  default_duration_minutes: z.coerce.number().int().min(0).optional(),
  ot_required: z.enum(['yes', 'no']).optional(),
});

export const DOSAGE_FORM_CODES = ['TAB', 'CAP', 'SYP', 'INJ', 'LOTION', 'CREAM', 'GEL', 'OINT', 'SHAMPOO', 'SOAP', 'OIL', 'DROPS', 'INHALER', 'OTH'] as const;
export const DOSAGE_UNITS = ['tab', 'ml', 'mg', 'drops', 'application'] as const;
export const dosageFormDataSchema = z.object({
  print_prefix: z.string().trim().max(10).optional(),
  default_unit: z.preprocess((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v), z.enum(DOSAGE_UNITS)).optional(),
  route: z.enum(['oral', 'iv', 'im', 'sc', 'topical', 'inhalation', 'rectal', 'ophthalmic']).optional(),
});

export const frequencyDataSchema = z.object({
  // null for SOS (as needed)
  times_per_week: z.preprocess((v) => (v === '' || v === undefined ? undefined : v === null ? null : Number(v)),
    z.number().min(0).max(70).nullable()).optional(),
  doses_per_day: z.coerce.number().int().min(0).optional(),
  interval_hours: z.coerce.number().min(0).optional(),
  timing_description: z.string().optional(),
  with_food: z.enum(['before', 'after', 'with', 'empty_stomach', 'any']).optional(),
});

export const bedTypeDataSchema = z.object({
  is_critical_care: yesNoBool.optional(),
  default_nurse_ratio: z.string().trim().regex(/^1:\d{1,2}$/, 'Format 1:n, e.g. 1:6').optional(),
  category: z.string().optional(),
  oxygen_supported: z.enum(['yes', 'no']).optional(),
  ventilator_supported: z.enum(['yes', 'no']).optional(),
  nurse_to_patient_ratio: z.string().optional(),
}).passthrough();

// [V2] 3 New Master Schemas
export const inspectionChecklistDataSchema = z.object({
  authority: z.enum([
    'nabh',
    'district_health',
    'fire_safety',
    'pollution_control',
    'drug_inspector',
    'aarogyasri_trust',
    'insurance_empanelment',
    'internal',
  ]).optional(),
  area: z.string().optional(),
  items: z.array(z.object({
    question: z.string(),
    expected: z.string().optional(),
    weight: z.coerce.number().optional(),
  })).optional().default([]),
  pass_score: z.coerce.number().min(0).max(100).optional().default(80),
});

export const expenditureCategoryDataSchema = z.object({
  approval_needed_above: z.coerce.number().min(0).optional().default(500),
});

export const drugScheduleDataSchema = z.object({
  prescription_required: yesNoBool.optional().default(true),
  register_required: yesNoBool.optional().default(false),
});

export const DATA_SCHEMAS: Record<string, z.ZodObject<z.ZodRawShape>> = {
  diagnosis: diagnosisDataSchema,
  drug: drugDataSchema,
  lab_test: labTestDataSchema,
  radiology: radiologyDataSchema,
  speciality: specialityDataSchema,
  department: departmentDataSchema,
  procedure: procedureDataSchema,
  dosage_form: dosageFormDataSchema,
  frequency: frequencyDataSchema,
  bed_type: bedTypeDataSchema,
  inspection_checklist: inspectionChecklistDataSchema,
  expenditure_category: expenditureCategoryDataSchema,
  drug_schedule: drugScheduleDataSchema,
};

export const MasterItemSchema = z.object({
  type: z.string().optional(),
  code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(250),
  data: z.record(z.string(), z.unknown()).optional().default({}),
  meta: z.record(z.string(), z.unknown()).optional(),
  category: z.string().optional(),
  description: z.string().optional(),
  status: z.enum(['active', 'inactive']).default('active'),
}).passthrough();

export const UpdateMasterItemSchema = MasterItemSchema.partial();

export const MasterStatusSchema = z.object({ status: z.enum(['active', 'inactive']) });

// Type-specific list filters (spec 8.2), matched exactly against the data JSON
export const TYPE_FILTERS: Record<string, string[]> = {
  diagnosis: ['category', 'chapter'],
  drug: ['schedule', 'dosage_form', 'route'],
  lab_test: ['department', 'sample_type'],
  radiology: ['modality', 'body_part', 'contrast_required'],
  speciality: [],
  department: ['type'],
  procedure: ['speciality', 'anaesthesia_type', 'department'],
  dosage_form: ['default_unit', 'route'],
  frequency: [],
  bed_type: ['default_nurse_ratio', 'category'],
  inspection_checklist: ['authority', 'area'],
  expenditure_category: [],
  drug_schedule: ['prescription_required', 'register_required'],
};

export const MasterFilterSchema = z.object({
  search: z.string().optional(),
  status: z.enum(['active', 'inactive']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.string().optional().default('name'),
  order: z.enum(['asc', 'desc']).optional().default('asc'),
});

export function validateMasterType(type: string): void {
  if (!(MASTER_TYPES as readonly string[]).includes(type)) {
    throw Object.assign(
      new Error(`Invalid master type. Allowed: ${MASTER_TYPES.join(', ')}`),
      { status: 400, code: 'INVALID_TYPE' }
    );
  }
}

export type MasterItemInput = z.infer<typeof MasterItemSchema>;
export type UpdateMasterItemInput = z.infer<typeof UpdateMasterItemSchema>;
export type MasterFilterInput = z.infer<typeof MasterFilterSchema>;
