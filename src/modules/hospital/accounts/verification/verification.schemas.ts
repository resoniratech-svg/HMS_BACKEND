import { z } from 'zod';

export const ListBillsQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  counter: z.string().uuid().optional(),
  user: z.string().uuid().optional(),
  shift: z.string().optional(),
  type: z.string().optional(),
  verification: z.enum(['pending', 'verified', 'flagged']).optional(),
  flags: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const VerifyBatchSchema = z.object({
  ids: z.array(z.string().uuid()).min(1, 'At least one bill ID is required'),
});

export const FlagBillSchema = z.object({
  reason: z.string().min(3, 'Flag reason is required (min 3 chars)'),
});

export const ResolveFlagSchema = z.object({
  note: z.string().optional(),
});

export const ChecksQuerySchema = z.object({
  date: z.string().optional(),
});
