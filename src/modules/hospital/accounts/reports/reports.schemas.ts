import { z } from 'zod';

export const CollectionsReportQuerySchema = z.object({
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  paymentMethod: z.string().optional(),
  payerType: z.string().optional(),
  counterId: z.string().uuid().optional(),
  format: z.enum(['json', 'csv']).default('json'),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(200).optional().default(50),
});

export type CollectionsReportQueryInput = z.input<typeof CollectionsReportQuerySchema>;

export const DailyRegisterQuerySchema = z.object({
  date: z.string().optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  format: z.enum(['json', 'csv']).default('json'),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(200).optional().default(50),
});

export type DailyRegisterQueryInput = z.input<typeof DailyRegisterQuerySchema>;

export const RevenueByDeptQuerySchema = z.object({
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  format: z.enum(['json', 'csv']).default('json'),
});

export type RevenueByDeptQueryInput = z.input<typeof RevenueByDeptQuerySchema>;

export const PayerSettlementReportQuerySchema = z.object({
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  payerType: z.string().optional(),
  partyId: z.string().uuid().optional(),
  format: z.enum(['json', 'csv']).default('json'),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(200).optional().default(50),
});

export type PayerSettlementReportQueryInput = z.input<typeof PayerSettlementReportQuerySchema>;
