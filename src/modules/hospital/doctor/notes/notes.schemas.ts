import { z } from 'zod';

export const NOTE_TYPES = [
  'opd_consultation',
  'emergency',
  'admission',
  'round',
  'consult_request',
  'consult_reply',
  'pre_anaesthesia',
  'operation',
  'anaesthesia_record',
  'procedure',
  'transfer',
  'death',
  'resuscitation',
  'lama_advice',
  'referral_out',
  'discharge_summary',
  'delivery',
  'newborn_exam',
  'icu_daily',
  'daycare_plan',
  'daycare_session',
  'addendum',
] as const;

export type NoteType = (typeof NOTE_TYPES)[number];

export const CreateNoteSchema = z.object({
  patientId: z.string().uuid().optional(),
  encounterId: z.string().uuid(),
  noteType: z.enum(NOTE_TYPES),
  content: z.record(z.string(), z.any()).default({}),
  freeText: z.string().optional().nullable(),
  status: z.enum(['draft', 'signed']).optional().default('draft'),
  appliesAt: z.string().datetime().optional(),
  lateEntry: z.boolean().optional().default(false),
  cosignRequired: z.boolean().optional().default(false),
  cosignerId: z.string().uuid().optional().nullable(),
  parentNoteId: z.string().uuid().optional().nullable(),
  surgeryId: z.string().uuid().optional().nullable(),
  restricted: z.boolean().optional().default(false),
  attachments: z.array(z.any()).optional().default([]),
});

export const UpdateNoteSchema = z.object({
  content: z.record(z.string(), z.any()).optional(),
  freeText: z.string().optional().nullable(),
  appliesAt: z.string().datetime().optional(),
  lateEntry: z.boolean().optional(),
  cosignRequired: z.boolean().optional(),
  cosignerId: z.string().uuid().optional().nullable(),
  attachments: z.array(z.any()).optional(),
});

export const SignNoteSchema = z.object({
  cosignRequired: z.boolean().optional(),
  cosignerId: z.string().uuid().optional().nullable(),
});

export const AmendNoteSchema = z.object({
  amendReason: z.string().min(5, 'Amendment reason must be at least 5 characters long'),
  content: z.record(z.string(), z.any()),
  freeText: z.string().optional().nullable(),
});

export const CosignNoteSchema = z.object({
  action: z.enum(['cosign', 'return']),
  comment: z.string().optional().nullable(),
});

export const SaveNoteTemplateSchema = z.object({
  name: z.string().min(1).max(120),
  noteType: z.enum(NOTE_TYPES),
  content: z.record(z.string(), z.any()),
  shared: z.boolean().optional().default(false),
});

export type CreateNoteInput = z.input<typeof CreateNoteSchema>;
export type UpdateNoteInput = z.input<typeof UpdateNoteSchema>;
export type SignNoteInput = z.input<typeof SignNoteSchema>;
export type AmendNoteInput = z.input<typeof AmendNoteSchema>;
export type CosignNoteInput = z.input<typeof CosignNoteSchema>;
export type SaveNoteTemplateInput = z.input<typeof SaveNoteTemplateSchema>;
