import { z } from 'zod';

export const HANDOVER_SCOPES = [
  'doctor_shift',
  'nurse_shift',
  'transfer',
  'mod_shift',
  'lab_shift',
  'pharmacy_shift',
  'reception_shift',
  'it_shift',
] as const;

export const SbarContentSchema = z.object({
  situation: z.string().min(1, 'Situation is required'),
  background: z.string().min(1, 'Background is required'),
  assessment: z.string().min(1, 'Assessment is required'),
  recommendation: z.string().min(1, 'Recommendation is required'),
  pendingItems: z.array(z.string()).optional().default([]),
  precautions: z.array(z.string()).optional().default([]),
  patients: z.array(z.record(z.string(), z.any())).optional().default([]),
});

export const CreateHandoverSchema = z.object({
  scope: z.enum(HANDOVER_SCOPES).default('doctor_shift'),
  toUserId: z.string().uuid().optional().nullable(),
  wardIds: z.array(z.string().uuid()).optional().default([]),
  encounterId: z.string().uuid().optional().nullable(),
  shiftName: z.string().max(30).optional().nullable(),
  shiftDate: z.string().optional().nullable(),
  ackDueMinutes: z.number().int().positive().optional().default(30),
  content: SbarContentSchema,
});

export const AcknowledgeHandoverSchema = z.object({
  note: z.string().optional().nullable(),
});

export type CreateHandoverInput = z.input<typeof CreateHandoverSchema>;
export type AcknowledgeHandoverInput = z.input<typeof AcknowledgeHandoverSchema>;
