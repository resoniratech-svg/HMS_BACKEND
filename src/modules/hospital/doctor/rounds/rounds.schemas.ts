import { z } from 'zod';

export const ExaminationFindingsSchema = z.object({
  general: z.string().optional(),
  wound: z.string().optional(),
  drains: z.string().optional(),
  cvs: z.string().optional(),
  rs: z.string().optional(),
  pa: z.string().optional(),
  cns: z.string().optional(),
});

export const CreateRoundNoteSchema = z.object({
  encounterId: z.string().uuid(),
  subjective: z.string().min(1, 'Subjective findings/complaints required'),
  examination: ExaminationFindingsSchema.optional().default({}),
  assessment: z.string().min(1, 'Clinical assessment is required'),
  plan: z.string().min(1, 'Treatment plan/orders required'),
  freeText: z.string().optional().nullable(),
  seenToday: z.boolean().optional().default(true),
  rate: z.number().nonnegative().optional(),
});

export const ReplyRoundNoteSchema = z.object({
  content: z.record(z.string(), z.any()).default({}),
  freeText: z.string().optional().nullable(),
});

export type CreateRoundNoteInput = z.input<typeof CreateRoundNoteSchema>;
export type ReplyRoundNoteInput = z.input<typeof ReplyRoundNoteSchema>;
