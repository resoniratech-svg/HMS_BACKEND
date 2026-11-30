import { z } from 'zod';

export const OpdReturnLineSchema = z.object({
  itemId: z.string().uuid(),
  batchNo: z.string().min(1).max(40),
  qty: z.number().positive(),
  condition: z.enum(['good', 'damaged', 'expired']).default('good'),
  refundRate: z.number().positive().optional(),
});

export const OpdReturnSchema = z.object({
  billId: z.string().uuid(),
  storeId: z.string().uuid(),
  counterId: z.string().uuid().optional(),
  reason: z.string().min(3).max(255),
  lines: z.array(OpdReturnLineSchema).min(1),
});

export const IpdReturnLineSchema = z.object({
  itemId: z.string().uuid(),
  batchNo: z.string().min(1).max(40),
  qty: z.number().positive(),
  condition: z.enum(['good', 'damaged', 'expired']).default('good'),
  rate: z.number().positive(),
});

export const IpdReturnSchema = z.object({
  storeId: z.string().uuid(),
  encounterId: z.string().uuid(),
  patientId: z.string().uuid(),
  stockDocumentId: z.string().uuid().optional(),
  reason: z.string().min(3).max(255),
  lines: z.array(IpdReturnLineSchema).min(1),
});

export type OpdReturnLineInput = z.input<typeof OpdReturnLineSchema>;
export type OpdReturnInput = z.input<typeof OpdReturnSchema>;
export type IpdReturnLineInput = z.input<typeof IpdReturnLineSchema>;
export type IpdReturnInput = z.input<typeof IpdReturnSchema>;

export const LookupBillReturnSchema = z.object({
  billNo: z.string().min(1).optional(),
  billId: z.string().uuid().optional(),
}).refine((data) => data.billNo || data.billId, {
  message: 'Either billNo or billId is required',
  path: ['billNo'],
});

export const AcceptWardReturnDocSchema = z.object({
  storeId: z.string().uuid().optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        batchNo: z.string().min(1).max(40),
        qty: z.number().positive(),
        condition: z.enum(['good', 'damaged', 'expired']).default('good'),
        rate: z.number().positive().optional(),
      })
    )
    .optional(),
  notes: z.string().max(255).optional(),
});

export const SupplierReturnLineSchema = z.object({
  itemId: z.string().uuid(),
  batchNo: z.string().min(1).max(40),
  qty: z.number().positive(),
  rate: z.number().positive().optional(),
  condition: z.enum(['expired', 'damaged', 'recalled', 'near_expiry', 'excess']).default('expired'),
  reason: z.string().max(255).optional(),
});

export const SupplierReturnSchema = z.object({
  supplierId: z.string().uuid(),
  storeId: z.string().uuid(),
  reason: z.string().min(3).max(255),
  supplierInvoiceNo: z.string().max(100).optional(),
  lines: z.array(SupplierReturnLineSchema).min(1),
});

export type LookupBillReturnInput = z.input<typeof LookupBillReturnSchema>;
export type AcceptWardReturnDocInput = z.input<typeof AcceptWardReturnDocSchema>;
export type SupplierReturnLineInput = z.input<typeof SupplierReturnLineSchema>;
export type SupplierReturnInput = z.input<typeof SupplierReturnSchema>;

