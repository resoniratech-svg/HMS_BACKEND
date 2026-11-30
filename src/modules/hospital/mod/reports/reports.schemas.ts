import { z } from 'zod';

export const morningSummaryQuerySchema = z.object({
  date: z.string().optional(), // YYYY-MM-DD
  branchId: z.string().uuid().optional(),
});

export type MorningSummaryQuery = z.infer<typeof morningSummaryQuerySchema>;

export const operationalMetricsQuerySchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  branchId: z.string().uuid().optional(),
});

export type OperationalMetricsQuery = z.infer<typeof operationalMetricsQuerySchema>;
