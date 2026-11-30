import { z } from 'zod';

export const FORM_PREFIXES = [
  'TAB',
  'CAP',
  'SYP',
  'INJ',
  'LOTION',
  'CREAM',
  'GEL',
  'OINT',
  'SHAMPOO',
  'SOAP',
  'OIL',
  'DROPS',
  'INHALER',
  'RESP',
  'PATCH',
  'OTH',
] as const;

export const PrescriptionItemSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.formPrefix) copy.formPrefix = 'TAB';
    if (!copy.frequencyCode) copy.frequencyCode = 'OD';
    if (!copy.route) copy.route = 'oral';
    return copy;
  }
  return val;
}, z.object({
  drugCode: z.string().max(40).optional().nullable(),
  isFreeText: z.boolean().optional().default(false),
  name: z.string().min(1).max(200),
  formPrefix: z.string().min(1).max(10).default('TAB'),
  strength: z.string().max(60).optional().nullable(),
  composition: z.string().max(300).optional().nullable(),
  dose: z.string().max(40).optional().nullable(),
  doseUnit: z.string().max(15).optional().nullable(),
  pattern: z.string().max(30).optional().nullable(),
  frequencyCode: z.string().min(1).max(20).default('OD'),
  route: z.string().min(1).max(20).default('oral'),
  timing: z.string().max(40).optional().nullable(),
  durationValue: z.number().int().positive().optional().nullable(),
  durationUnit: z.enum(['days', 'weeks', 'months', 'continue']).optional().default('days'),
  quantity: z.number().positive().optional().nullable(),
  instruction: z.string().max(300).optional().nullable(),
  substitutionOk: z.boolean().optional().default(true),
  orderKind: z.enum(['scheduled', 'prn', 'stat', 'infusion']).optional().default('scheduled'),
  infusion: z.record(z.string(), z.any()).optional().nullable(),
  prnMaxPerDay: z.number().int().positive().optional().nullable(),
  controlledDrug: z.boolean().optional().default(false),
  overrides: z
    .array(
      z.object({
        code: z.string().optional(),
        type: z.string().optional(),
        reason: z.string().min(1, 'Override reason is required'),
      }),
    )
    .optional()
    .default([]),
}));

export const CreatePrescriptionSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.items && Array.isArray(copy.medications)) {
      copy.items = copy.medications;
    }
    return copy;
  }
  return val;
}, z.object({
  encounterId: z.string().uuid(),
  patientId: z.string().uuid().optional(),
  context: z.enum(['opd', 'ipd', 'discharge', 'emergency']).default('opd'),
  signed: z.boolean().optional().default(true),
  items: z.array(PrescriptionItemSchema).min(1, 'At least one medication item required'),
}));

export const CheckSafetySchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.items && Array.isArray(copy.medications)) {
      copy.items = copy.medications;
    }
    return copy;
  }
  return val;
}, z.object({
  encounterId: z.string().uuid().optional(),
  patientId: z.string().uuid().optional(),
  items: z.array(PrescriptionItemSchema).min(1, 'At least one medication item required'),
}).refine(data => data.encounterId || data.patientId, {
  message: 'Either encounterId or patientId must be provided',
}));

export const ModifyOrderSchema = z.object({
  dose: z.string().max(40).optional(),
  doseUnit: z.string().max(15).optional(),
  pattern: z.string().max(30).optional(),
  frequencyCode: z.string().max(20).optional(),
  route: z.string().max(20).optional(),
  timing: z.string().max(40).optional(),
  durationValue: z.number().int().positive().optional(),
  durationUnit: z.enum(['days', 'weeks', 'months', 'continue']).optional(),
  instruction: z.string().max(300).optional(),
  reason: z.string().min(1, 'Modification reason is required'),
});

export const StopOrderSchema = z.object({
  reason: z.string().min(1, 'Stop reason is required'),
});

export const HoldOrderSchema = z.object({
  reason: z.string().min(1, 'Hold reason is required'),
});

export const SavePrescriptionTemplateSchema = z.object({
  name: z.string().min(1).max(120),
  shared: z.boolean().optional().default(false),
  items: z.array(PrescriptionItemSchema).min(1, 'At least one medication item required in template'),
});

export type PrescriptionItemInput = z.input<typeof PrescriptionItemSchema>;
export type CreatePrescriptionInput = z.input<typeof CreatePrescriptionSchema>;
export type CheckSafetyInput = z.input<typeof CheckSafetySchema>;
export type ModifyOrderInput = z.input<typeof ModifyOrderSchema>;
export type StopOrderInput = z.input<typeof StopOrderSchema>;
export type HoldOrderInput = z.input<typeof HoldOrderSchema>;
export type SavePrescriptionTemplateInput = z.input<typeof SavePrescriptionTemplateSchema>;
