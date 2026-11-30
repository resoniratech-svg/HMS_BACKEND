import { z } from 'zod';

export const StartScanSchema = z
  .object({
    identityMethod: z.enum(['scan', 'manual']).optional(),
    identity_method: z.enum(['scan', 'manual']).optional(),
    scannedValue: z.string().optional(),
    scanned_value: z.string().optional(),
    machine_code: z.string().min(1, 'Machine code is required'),
    technician_id: z.string().uuid().optional(),
    protocol: z.string().optional(),
  })
  .refine((data) => data.identityMethod || data.identity_method, {
    message: 'Identity method (scan or manual) is required',
    path: ['identityMethod'],
  });
export type StartScanInput = z.infer<typeof StartScanSchema>;

export const ContrastLogSchema = z.object({
  agent: z.string().min(1, 'Contrast agent name is required'),
  dose: z.number().positive('Dose must be greater than zero'),
  unit: z.string().default('mL'),
  route: z.enum(['IV', 'oral', 'rectal', 'intrathecal', 'intra-articular', 'other']).default('IV'),
  batch: z.string().min(1, 'Batch number is required'),
  given_by: z.string().uuid().optional(),
});
export type ContrastLogInput = z.infer<typeof ContrastLogSchema>;

export const ContrastReactionSchema = z
  .object({
    severity: z.enum(['mild', 'moderate', 'severe']),
    symptoms: z.array(z.string().min(1)).min(1, 'At least one symptom must be specified'),
    treatment_given: z.string().optional(),
    immediate_action_taken: z.string().optional(),
    physician_notified: z.string().optional(),
  })
  .refine((data) => data.treatment_given || data.immediate_action_taken, {
    message: 'Treatment or immediate action taken must be documented',
    path: ['treatment_given'],
  });
export type ContrastReactionInput = z.infer<typeof ContrastReactionSchema>;

export const SedationSchema = z.object({
  agent: z.string().min(1, 'Sedation agent is required'),
  dose: z.string().min(1, 'Sedation dose is required'),
  route: z.string().optional(),
  administered_by: z.string().min(1, 'Administered by is required'),
  vitals: z.record(z.string(), z.any()).optional(),
});
export type SedationInput = z.infer<typeof SedationSchema>;

export const DoseLogSchema = z.object({
  dlp: z.number().nonnegative().optional(), // Dose Length Product (mGy*cm)
  dlp_mgy_cm: z.number().nonnegative().optional(),
  ctdi: z.number().nonnegative().optional(), // CTDIvol (mGy)
  ctdivol_mgy: z.number().nonnegative().optional(),
  dap: z.number().nonnegative().optional(), // Dose Area Product (Gy*cm2)
  dap_gy_cm2: z.number().nonnegative().optional(),
  kvp: z.number().nonnegative().optional(),
  mas: z.number().nonnegative().optional(),
  exposure_time_ms: z.number().nonnegative().optional(),
  units: z.string().optional(),
});
export type DoseLogInput = z.infer<typeof DoseLogSchema>;

export const RepeatViewSchema = z.object({
  reason: z.string().min(3, 'Detailed reason for repeat / technical reject is required'),
  views_count: z.number().int().positive().default(1),
  corrective_action: z.string().optional(),
});
export type RepeatViewInput = z.infer<typeof RepeatViewSchema>;

export const ConsumablesUsageSchema = z.object({
  items: z.array(
    z.object({
      item_id: z.string().uuid(),
      qty: z.number().positive(),
      batch_no: z.string().optional(),
      location_id: z.string().uuid().optional(),
    })
  ).min(1, 'At least one consumable item must be specified'),
});
export type ConsumablesUsageInput = z.infer<typeof ConsumablesUsageSchema>;

export const KeyImagesSchema = z.object({
  key_images: z.array(
    z.object({
      url: z.string().min(1),
      description: z.string().optional(),
      series: z.number().int().optional(),
      instance: z.number().int().optional(),
    })
  ).min(1, 'At least one key image must be provided'),
});
export type KeyImagesInput = z.infer<typeof KeyImagesSchema>;
