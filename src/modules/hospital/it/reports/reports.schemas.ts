import { z } from 'zod';

export const AllowedItReports = [
  'tickets',
  'devices',
  'printers',
  'integration-uptime',
  'message-delivery',
  'login-support',
  'downtime',
  'assets-issued',
] as const;

export type ItReportType = (typeof AllowedItReports)[number];

export const ReportQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  format: z.enum(['json', 'excel', 'pdf']).optional().default('json'),
  branchId: z.string().optional(),
});

export type ReportQueryInput = z.infer<typeof ReportQuerySchema>;
