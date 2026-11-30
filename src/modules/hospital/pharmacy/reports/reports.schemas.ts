import { z } from 'zod';

export const ReportQuerySchema = z.object({
  reportType: z.enum([
    'daily_sales',
    'item_sales',
    'batch_sales',
    'gst_breakdown',
    'expiry',
    'fast_slow_moving',
    'stock_valuation',
    'stock_ledger',
    'purchase_register',
    'supplier_summary',
    'controlled_consumption',
    'ward_consumption',
    'reorder_level',
    'returns_refunds',
    'prescribing_audit',
  ]),
  storeId: z.string().uuid().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  itemId: z.string().uuid().optional(),
  supplierId: z.string().uuid().optional(),
  format: z.enum(['json', 'csv', 'pdf']).default('json'),
});

export type ReportQueryInput = z.infer<typeof ReportQuerySchema>;
