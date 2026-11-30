import { z } from 'zod';

export const FilterUsersSchema = z.object({
  q: z.string().optional(),
  role: z.string().optional(),
  department: z.string().uuid().optional(),
  branch: z.string().uuid().optional(),
  locked: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => (val === undefined ? undefined : val === 'true')),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const UserActionReasonSchema = z.object({
  reason: z.string().trim().min(3, 'A descriptive reason (min 3 characters) is required'),
});

export const LoginHistoryQuerySchema = z.object({
  from: z.string().datetime({ offset: true }).optional().or(z.string().date().optional()),
  to: z.string().datetime({ offset: true }).optional().or(z.string().date().optional()),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const AccessRequestSchema = z.object({
  target_user_id: z.string().uuid().optional(),
  target_name: z.string().trim().optional(),
  target_email: z.string().email().optional(),
  target_mobile: z.string().optional(),
  requested_role: z.string().trim().min(2, 'Requested role is required'),
  requested_sub_role: z.string().trim().optional(),
  requested_modules: z.array(z.string()).optional().default([]),
  reason: z.string().trim().min(5, 'A detailed justification (min 5 characters) is required'),
  justification: z.string().trim().optional(),
});

export const ListAccessRequestsSchema = z.object({
  status: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const SecurityWatchQuerySchema = z.object({
  window: z.coerce.number().int().min(1).max(1440).optional(),
});
