import { z } from 'zod';

export const DashboardQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  date: z.string().optional(),
});

export type DashboardQueryInput = z.infer<typeof DashboardQuerySchema>;
