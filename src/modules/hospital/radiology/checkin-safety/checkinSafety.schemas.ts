import { z } from 'zod';

export const CheckInSchema = z
  .object({
    identityMethod: z.enum(['scan', 'manual']).optional(),
    identity_method: z.enum(['scan', 'manual']).optional(),
    scannedValue: z.string().optional(),
    scanned_value: z.string().optional(),
    confirmedFields: z
      .object({
        name: z.string().optional(),
        patientNo: z.string().optional(),
        dob: z.string().optional(),
      })
      .optional(),
    weight_kg: z.number().positive().optional(),
    preparation_followed: z.boolean().default(true),
    old_films_received: z.boolean().default(false),
  })
  .refine((data) => data.identityMethod || data.identity_method, {
    message: 'Identity method (scan or manual) is required',
    path: ['identityMethod'],
  });

export const SafetyAnswersSchema = z.object({
  checklist_code: z.string().optional(),
  answers: z.record(z.string(), z.any()).default({}),
  pregnancy: z
    .object({
      status: z.enum(['not_applicable', 'negative', 'possible', 'pregnant']),
      lmp: z.string().optional().nullable(),
      test_result: z.string().optional().nullable(),
    })
    .optional(),
  kidney: z
    .object({
      test: z.string().optional(),
      value: z.number().optional(),
      unit: z.string().optional(),
      date: z.string().optional(),
      below_threshold: z.boolean().optional(),
    })
    .optional(),
  mri: z
    .object({
      device_found: z.boolean(),
      device_details: z.string().optional(),
      mri_safe: z.boolean().optional(),
    })
    .optional(),
  sedation: z
    .object({
      needed: z.boolean(),
      arranged_by: z.string().optional(),
      fasting_confirmed: z.boolean().optional(),
    })
    .optional(),
});

export const SafetyDecisionSchema = z.object({
  decision: z.enum(['proceed', 'alternative', 'cancel']),
  reason: z.string().min(3),
  alternative_procedure: z.string().optional(),
});

export const ConsentUploadSchema = z.object({
  type: z.enum(['contrast', 'interventional', 'sedation']),
  file: z.any().optional(),
  notes: z.string().optional(),
});

export const ProtocolSchema = z.object({
  protocol: z.string().min(2),
  contrast_needed: z.boolean().optional(),
  notes: z.string().optional(),
});
