import { z } from 'zod';

export const dashboardQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
});

export const updatesQuerySchema = z.object({
  since: z.string().optional(),
});

export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;
export type UpdatesQuery = z.infer<typeof updatesQuerySchema>;
