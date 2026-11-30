import { z } from 'zod';

export const GetWardQueueQuerySchema = z.object({
  wardId: z.string().uuid().optional(),
  status: z
    .enum(['all', 'pending', 'stat', 'verified', 'queried', 'supplied'])
    .optional()
    .default('all'),
  isStat: z
    .union([z.boolean(), z.string().transform((val) => val === 'true')])
    .optional(),
  search: z.string().max(100).optional(),
});

export const VerifyOrderSchema = z.object({
  orderId: z.string().max(40).optional(),
  note: z.string().max(500).optional(),
});

export const QueryOrderSchema = z.object({
  orderId: z.string().max(40).optional(),
  question: z.string().min(3).max(500),
});

export const SupplyIpdOrderLineSchema = z.object({
  orderId: z.string().max(40).optional(),
  itemId: z.string().uuid(),
  batchNo: z.string().min(1).max(40),
  qty: z.number().positive(),
  mrp: z.number().min(0).optional(),
  purchaseRate: z.number().min(0).optional(),
});

export const SupplyIpdOrdersSchema = z.object({
  storeId: z.string().uuid(),
  encounterId: z.string().uuid(),
  patientId: z.string().uuid(),
  supplyHours: z.number().int().min(1).max(72).optional(),
  lines: z.array(SupplyIpdOrderLineSchema).min(1),
  isStat: z.boolean().optional().default(false),
});

export const FulfillWardIndentSchema = z.object({
  indentId: z.string().uuid().optional(),
  storeId: z.string().uuid(),
  lines: z.array(SupplyIpdOrderLineSchema).min(1),
});

export const GetDischargeQueueQuerySchema = z.object({
  search: z.string().max(100).optional(),
  status: z.string().optional(),
});

export const DispenseDischargeSchema = z.object({
  storeId: z.string().uuid(),
  encounterId: z.string().uuid(),
  patientId: z.string().uuid(),
  prescriptionNo: z.string().optional(),
  lines: z.array(SupplyIpdOrderLineSchema).min(1),
  counterId: z.string().uuid().optional(),
  payments: z
    .array(
      z.object({
        mode: z.enum(['cash', 'upi', 'card', 'cheque', 'bank_transfer', 'credit']),
        amount: z.number().positive(),
        referenceNo: z.string().max(50).optional(),
      })
    )
    .optional(),
});

export type GetWardQueueQueryInput = z.infer<typeof GetWardQueueQuerySchema>;
export type VerifyOrderInput = z.input<typeof VerifyOrderSchema>;
export type QueryOrderInput = z.input<typeof QueryOrderSchema>;
export type SupplyIpdOrderLineInput = z.input<typeof SupplyIpdOrderLineSchema>;
export type SupplyIpdOrdersInput = z.input<typeof SupplyIpdOrdersSchema>;
export type FulfillWardIndentInput = z.input<typeof FulfillWardIndentSchema>;
export type DispenseDischargeInput = z.input<typeof DispenseDischargeSchema>;
