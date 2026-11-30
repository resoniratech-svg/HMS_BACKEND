import { z } from 'zod';

export const PasswordRequestFilterSchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'expired']).optional(),
  hospitalId: z.string().uuid().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const RejectPasswordRequestSchema = z.object({
  reason: z.string().trim().min(1, 'Reason required').max(500),
});

export type PasswordRequestFilterInput = z.infer<typeof PasswordRequestFilterSchema>;
export type RejectPasswordRequestInput = z.infer<typeof RejectPasswordRequestSchema>;
