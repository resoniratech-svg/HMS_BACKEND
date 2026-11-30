import { z } from 'zod';

export const SaleLineItemSchema = z.object({
  orderId: z.string().max(40).optional(), // For opd_rx
  itemId: z.string().uuid(),
  batchNo: z.string().min(1).max(40),
  qty: z.number().positive(),
  mrp: z.number().min(0).optional(),
  purchaseRate: z.number().min(0).optional(),
  discountPercent: z.number().min(0).max(100).optional().default(0),
});

export const PaymentMethodSchema = z.object({
  mode: z.enum(['cash', 'upi', 'card', 'cheque', 'bank_transfer', 'credit']),
  amount: z.number().positive(),
  referenceNo: z.string().max(50).optional(),
});

export const PreviewSaleSchema = z.object({
  storeId: z.string().uuid(),
  lines: z.array(SaleLineItemSchema).min(1),
  couponCode: z.string().max(30).optional(),
  patientId: z.string().uuid().optional(),
});

export const SellPrescriptionSchema = z.object({
  kind: z.enum(['opd_rx', 'walkin', 'otc', 'staff']),
  storeId: z.string().uuid(),
  counterId: z.string().uuid().optional(),
  patientId: z.string().uuid().optional(),
  encounterId: z.string().uuid().optional(),
  prescriptionNo: z.string().optional(),
  customer: z
    .object({
      name: z.string().min(1).max(100),
      mobile: z.string().min(7).max(15).optional(),
      age: z.number().int().min(0).max(150).optional(),
    })
    .optional(),
  outsidePrescriber: z
    .object({
      name: z.string().min(1).max(100),
      registrationNo: z.string().max(60).optional(),
      clinic: z.string().max(150).optional(),
      prescriptionFileId: z.string().uuid().optional(),
    })
    .optional(),
  lines: z.array(SaleLineItemSchema).min(1),
  payments: z.array(PaymentMethodSchema).min(1),
  couponCode: z.string().max(30).optional(),
  discountReason: z.string().max(255).optional(),
  supervisorOverrideToken: z.string().optional(),
  notes: z.string().max(500).optional(),
});

export const ListBillsQuerySchema = z.object({
  storeId: z.string().uuid().optional(),
  counterId: z.string().uuid().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(['paid', 'cancelled', 'all']).optional(),
  kind: z.enum(['opd_rx', 'walkin', 'otc', 'staff', 'all']).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

export const CancelBillSchema = z.object({
  reason: z.string().min(3).max(255),
  supervisorOverrideToken: z.string().optional(),
});

export type SaleLineItemInput = z.input<typeof SaleLineItemSchema>;
export type PaymentMethodInput = z.input<typeof PaymentMethodSchema>;
export type PreviewSaleInput = z.input<typeof PreviewSaleSchema>;
export type SellPrescriptionInput = z.input<typeof SellPrescriptionSchema>;
export type ListBillsQueryInput = z.infer<typeof ListBillsQuerySchema>;
export type CancelBillInput = z.input<typeof CancelBillSchema>;
