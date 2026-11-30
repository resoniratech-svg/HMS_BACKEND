import { z } from 'zod';

export const queryAuditLogsSchema = z.object({
  userId: z.string().uuid().optional(),
  userRole: z.string().optional(),
  module: z.string().optional(),
  action: z.string().optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  limit: z.coerce.number().min(1).max(200).default(50),
  offset: z.coerce.number().min(0).default(0),
  page: z.coerce.number().min(1).optional(),
});
