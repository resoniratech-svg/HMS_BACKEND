import { z } from 'zod';

export const GstRegisterQuerySchema = z.object({
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  supplyDirection: z.enum(['outward', 'inward', 'all']).default('all'),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(200).optional().default(50),
});

export type GstRegisterQueryInput = z.infer<typeof GstRegisterQuerySchema>;

export const TdsRegisterQuerySchema = z.object({
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  tdsDirection: z.enum(['deducted', 'suffered', 'all']).default('all'),
  section: z.string().optional(),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(200).optional().default(50),
});

export type TdsRegisterQueryInput = z.infer<typeof TdsRegisterQuerySchema>;

export const DayBookQuerySchema = z.object({
  date: z.string().optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  category: z.string().optional(),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(200).optional().default(50),
});

export type DayBookQueryInput = z.infer<typeof DayBookQuerySchema>;

export const TaxExportSchema = z.object({
  type: z.enum(['day_book', 'gst', 'tds']),
  format: z.enum(['tally_xml', 'csv']).default('csv'),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  section: z.string().optional(),
});

export type TaxExportInput = z.infer<typeof TaxExportSchema>;
