import { z } from 'zod';

export const CreatePurchaseRequestSchema = z.object({
  departmentId: z.string().uuid().optional(),
  lines: z.array(
    z.object({
      itemId: z.string().uuid(),
      qty: z.number().positive(),
      reason: z.string().max(255).optional(),
    })
  ).min(1),
  notes: z.string().max(500).optional(),
});

export const GrnLineSchema = z.object({
  itemId: z.string().uuid(),
  batchNo: z.string().min(1).max(40),
  mfgDate: z.string().optional(),
  expiryDate: z.string().min(4), // Mandatory YYYY-MM-DD
  qty: z.number().positive(),
  freeQty: z.number().min(0).default(0),
  purchaseRate: z.number().min(0),
  mrp: z.number().min(0),
  sellingRate: z.number().min(0).optional(),
  hsn: z.string().max(10).optional(),
  gstPercent: z.number().min(0).max(100).default(12),
  schedule: z.enum(['H', 'H1', 'X', 'G', 'S', 'OTC', 'none']).optional(),
  rack: z.string().max(50).optional(),
  storeId: z.string().uuid().optional(),
});

export const CreateGrnSchema = z
  .object({
    partyId: z.string().uuid().optional(),
    supplierId: z.string().uuid().optional(),
    toLocationId: z.string().uuid().optional(),
    storeId: z.string().uuid().optional(),
    poId: z.string().uuid().optional(),
    supplierInvoice: z.object({
      invoiceNo: z.string().min(1).max(50),
      invoiceDate: z.string().min(4),
      fileRef: z.record(z.string(), z.any()).optional(),
    }),
    lines: z.array(GrnLineSchema).min(1),
    notes: z.string().max(500).optional(),
  })
  .refine((data) => data.partyId || data.supplierId, {
    message: 'partyId or supplierId is required',
    path: ['partyId'],
  })
  .refine((data) => data.toLocationId || data.storeId, {
    message: 'toLocationId or storeId is required',
    path: ['toLocationId'],
  })
  .transform((data) => ({
    ...data,
    partyId: (data.partyId || data.supplierId)!,
    toLocationId: (data.toLocationId || data.storeId)!,
  }));
