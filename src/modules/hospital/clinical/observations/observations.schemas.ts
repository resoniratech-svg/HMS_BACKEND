import { z } from 'zod';

export const ObservationItemSchema = z.object({
  obsType: z.string().min(1).max(20),
  valueNum: z.number().optional().nullable(),
  valueText: z.string().max(100).optional().nullable(),
  unit: z.string().max(15).optional().nullable(),
  notes: z.string().max(200).optional().nullable(),
});

export const CreateObservationSetSchema = z.object({
  patientId: z.string().uuid(),
  encounterId: z.string().uuid(),
  setId: z.string().uuid().optional(),
  recordedAt: z.string().datetime().optional(),
  items: z.array(ObservationItemSchema).min(1, 'At least one observation item is required'),
});

export const CorrectObservationSchema = z.object({
  valueNum: z.number().optional().nullable(),
  valueText: z.string().max(100).optional().nullable(),
  unit: z.string().max(15).optional().nullable(),
  correctionReason: z.string().min(3, 'Correction reason is required'),
});

export type CreateObservationSetInput = z.infer<typeof CreateObservationSetSchema>;
export type CorrectObservationInput = z.infer<typeof CorrectObservationSchema>;
