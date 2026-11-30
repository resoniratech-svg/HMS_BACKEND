import { z } from 'zod';

export const MonthChecklistSchema = z.object({
  month: z.string().min(4, 'Month is required (e.g. 2026-11 or 2026-11-01)'),
});

export type MonthChecklistInput = z.infer<typeof MonthChecklistSchema>;

export const MonthLockSchema = z.object({
  month: z.string().min(4, 'Month is required (e.g. 2026-11 or 2026-11-01)'),
  branchId: z.string().uuid().optional(),
  notes: z.string().optional(),
  overrideWarnings: z.boolean().optional().default(false),
});

export type MonthLockInput = z.infer<typeof MonthLockSchema>;

export const MonthHistorySchema = z.object({
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(50).optional().default(20),
});

export type MonthHistoryInput = z.infer<typeof MonthHistorySchema>;
