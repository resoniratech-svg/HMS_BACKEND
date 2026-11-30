import { z } from 'zod';

export const StockQuerySchema = z.object({
  store: z.string().uuid().optional(),
  store_id: z.string().uuid().optional(),
  storeId: z.string().uuid().optional(),
  filter: z.enum(['low', 'expiring30', 'expiring60', 'expiring90', 'expired', 'schedule']).optional(),
  schedule: z.string().max(10).optional(),
  manufacturer: z.string().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(50),
});

export const TransferStockSchema = z
  .object({
    fromLocationId: z.string().uuid().optional(),
    fromStoreId: z.string().uuid().optional(),
    toLocationId: z.string().uuid().optional(),
    toStoreId: z.string().uuid().optional(),
    lines: z.array(
      z.object({
        itemId: z.string().uuid(),
        batchNo: z.string().min(1).max(40),
        qty: z.number().positive(),
      })
    ).min(1),
    reason: z.string().max(255).optional(),
  })
  .refine((data) => data.fromLocationId || data.fromStoreId, {
    message: 'fromLocationId or fromStoreId is required',
    path: ['fromLocationId'],
  })
  .refine((data) => data.toLocationId || data.toStoreId, {
    message: 'toLocationId or toStoreId is required',
    path: ['toLocationId'],
  })
  .transform((data) => ({
    ...data,
    fromLocationId: (data.fromLocationId || data.fromStoreId)!,
    toLocationId: (data.toLocationId || data.toStoreId)!,
  }));

export const FormularyCreateSchema = z.object({
  masterCode: z.string().optional(),
  code: z.string().max(40).optional(),
  name: z.string().max(200).optional(),
  brand: z.string().min(1).max(100),
  generic: z.string().min(1).max(100),
  composition: z.string().min(1).max(300),
  manufacturer: z.string().min(1).max(100),
  strength: z.string().min(1).max(60),
  dosageForm: z.string().min(1).max(30),
  pack: z.record(z.string(), z.any()).optional(),
  schedule: z.enum(['H', 'H1', 'X', 'G', 'S', 'OTC', 'none']).optional(),
  hsn: z.string().max(10).optional(),
  gstPercent: z.number().min(0).max(100).optional(),
  reorderLevel: z.number().min(0).optional(),
  minStock: z.number().min(0).optional(),
  maxStock: z.number().min(0).optional(),
  rack: z.string().max(50).optional(),
  substitutes: z.array(z.string().uuid()).optional(),
  highAlert: z.boolean().optional(),
  controlled: z.boolean().optional(),
  otcAllowed: z.boolean().optional(),
  barcode: z.string().max(50).optional(),
  localReason: z.string().min(3).optional(),
});

export const FormularyUpdateSchema = z.object({
  name: z.string().max(200).optional(),
  brand: z.string().max(100).optional(),
  reorderLevel: z.number().min(0).optional(),
  minStock: z.number().min(0).optional(),
  maxStock: z.number().min(0).optional(),
  rack: z.string().max(50).optional(),
  substitutes: z.array(z.string().uuid()).optional(),
  highAlert: z.boolean().optional(),
  controlled: z.boolean().optional(),
  otcAllowed: z.boolean().optional(),
  barcode: z.string().max(50).optional(),
  schedule: z.enum(['H', 'H1', 'X', 'G', 'S', 'OTC', 'none']).optional(),
  gstPercent: z.number().min(0).max(100).optional(),
  hsn: z.string().max(10).optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

export const PharmacyStockAdjustmentSchema = z.object({
  storeId: z.string().uuid(),
  reason: z
    .enum(['breakage', 'expiry', 'spillage', 'count_discrepancy', 'audit_adjustment', 'other'])
    .default('count_discrepancy'),
  notes: z.string().max(255).optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        batchNo: z.string().min(1).max(40),
        physicalQty: z.number().nonnegative(),
        systemQty: z.number().nonnegative(),
        adjustmentQty: z.number(),
        rate: z.number().positive().optional(),
        reason: z.string().max(100).optional(),
      })
    )
    .min(1),
});

export type PharmacyStockAdjustmentInput = z.input<typeof PharmacyStockAdjustmentSchema>;

