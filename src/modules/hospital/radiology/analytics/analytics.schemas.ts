import { z } from 'zod';

export const AnalyticsQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD format required').optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD format required').optional(),
  modality: z.string().optional(),
  branch_id: z.string().uuid().optional(),
});
export type AnalyticsQuery = z.infer<typeof AnalyticsQuerySchema>;
