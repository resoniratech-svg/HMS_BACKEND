import { z } from 'zod';

const phoneRegex = /^[6-9]\d{9}$/;

export const CreateUserSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email(),
  mobile: z.string().regex(phoneRegex, '10-digit mobile required'),
  role: z.enum(['super_admin', 'support_engineer', 'platform_finance']),
  status: z.enum(['active', 'inactive']).default('active'),
});

export const UpdateUserSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  email: z.string().email().optional(),
  mobile: z.string().regex(phoneRegex).optional(),
  role: z.enum(['super_admin', 'support_engineer', 'platform_finance']).optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

export const UserStatusSchema = z.object({ status: z.enum(['active', 'inactive']) });

export const UserFilterSchema = z.object({
  search: z.string().optional(),
  role: z.enum(['super_admin', 'support_engineer', 'platform_finance']).optional(),
  // "locked" = temporarily locked after failed logins (spec 12 list column)
  status: z.enum(['active', 'inactive', 'locked']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateUserInput = z.infer<typeof CreateUserSchema>;
export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;
export type UserFilterInput = z.infer<typeof UserFilterSchema>;
