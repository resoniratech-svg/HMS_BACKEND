import { z } from 'zod';

export const paymentSplitSchema = z.object({
  mode: z.enum(['cash', 'card', 'upi', 'cheque', 'bank_transfer', 'deposit']),
  amount: z.number().min(0.01, 'Amount must be greater than 0'),
  reference: z.string().optional(),
});

export const opdConsultationBillingSchema = z.object({
  encounterId: z.string().uuid(),
  patientId: z.string().uuid(),
  doctorId: z.string().uuid(),
  departmentId: z.string().uuid().optional(),
  visitType: z.enum(['new', 'follow_up', 'free_follow_up']).default('new'),
  rate: z.number().min(0).optional(), // overrides default price_item if authorized
  discount: z.number().min(0).default(0),
  discountReason: z.string().optional(),
  couponCode: z.string().optional(),
  isEmergency: z.boolean().default(false),
  paymentSplits: z.array(paymentSplitSchema).default([]),
  counterId: z.string().uuid().optional(),
  ledgerId: z.string().uuid().optional(),
  remarks: z.string().optional(),
});

export const serviceBillingItemSchema = z.object({
  priceItemId: z.string().uuid().optional(),
  sourceType: z.enum(['lab', 'radiology', 'procedure', 'package', 'consumable', 'misc']).default('lab'),
  serviceCode: z.string().min(1),
  serviceName: z.string().min(1),
  qty: z.number().int().min(1).default(1),
  rate: z.number().min(0),
  discount: z.number().min(0).default(0),
  discountReason: z.string().optional(),
  gstPercent: z.number().min(0).max(100).default(0),
  nonPayable: z.boolean().default(false),
  doctorUserId: z.string().uuid().optional(),
  referralCommissionPartyId: z.string().uuid().optional(),
});

export const orderServicesBillingSchema = z.object({
  encounterId: z.string().uuid(),
  patientId: z.string().uuid(),
  billType: z.enum(['lab', 'radiology', 'procedure', 'opd', 'daycare']).default('opd'),
  items: z.array(serviceBillingItemSchema).optional(),
  serviceOrderIds: z.array(z.string().uuid()).optional(),
  discountTotal: z.number().min(0).default(0),
  discountReason: z.string().optional(),
  couponCode: z.string().optional(),
  paymentSplits: z.array(paymentSplitSchema).default([]),
  counterId: z.string().uuid().optional(),
  ledgerId: z.string().uuid().optional(),
  remarks: z.string().optional(),
});

export const previewBillSchema = z.object({
  encounterId: z.string().uuid(),
  patientId: z.string().uuid(),
  items: z.array(serviceBillingItemSchema).optional(),
  chargeIds: z.array(z.string().uuid()).optional(),
  serviceOrderIds: z.array(z.string().uuid()).optional(),
  discountTotal: z.number().min(0).default(0),
  couponCode: z.string().optional(),
});

export const ipdDepositSchema = z.object({
  encounterId: z.string().uuid(),
  patientId: z.string().uuid(),
  amount: z.number().min(1, 'Deposit amount must be at least ₹1'),
  paymentSplits: z.array(paymentSplitSchema).min(1, 'At least one payment split required'),
  counterId: z.string().uuid().optional(),
  ledgerId: z.string().uuid().optional(),
  remarks: z.string().optional(),
});

export const ipdEstimateSchema = z.object({
  patientId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  bedTypeCode: z.string().min(1),
  estimatedDays: z.number().int().min(1).default(3),
  procedurePriceItemIds: z.array(z.string().uuid()).default([]),
  packagePriceItemId: z.string().uuid().optional(),
  expectedSurgeonFee: z.number().min(0).optional(),
  expectedAnaesthetistFee: z.number().min(0).optional(),
  remarks: z.string().optional(),
});

export const ipdFinalBillSchema = z.object({
  encounterId: z.string().uuid(),
  patientId: z.string().uuid(),
  discounts: z.number().min(0).default(0),
  discountReason: z.string().optional(),
  couponCode: z.string().optional(),
  paymentSplits: z.array(paymentSplitSchema).default([]),
  applyDeposits: z.boolean().default(true),
  counterId: z.string().uuid().optional(),
  ledgerId: z.string().uuid().optional(),
  bypassUnfinishedOrdersWarning: z.boolean().default(false),
  remarks: z.string().optional(),
});

export const recordPaymentSchema = z.object({
  billId: z.string().uuid(),
  encounterId: z.string().uuid().optional(),
  patientId: z.string().uuid().optional(),
  amount: z.number().min(0.01),
  splits: z.array(paymentSplitSchema).min(1),
  counterId: z.string().uuid().optional(),
  ledgerId: z.string().uuid().optional(),
  remarks: z.string().optional(),
});

export const refundPaymentSchema = z.object({
  billId: z.string().uuid().optional(),
  paymentId: z.string().uuid().optional(),
  encounterId: z.string().uuid().optional(),
  patientId: z.string().uuid().optional(),
  amount: z.number().min(0.01),
  mode: z.enum(['cash', 'bank_transfer', 'upi', 'original_source']).default('cash'),
  reason: z.string().min(3, 'Refund reason is mandatory'),
  counterId: z.string().uuid().optional(),
  ledgerId: z.string().uuid().optional(),
});

export const cancelBillSchema = z.object({
  reason: z.string().min(5, 'Reason for cancellation must be at least 5 characters'),
});

export const listBillsQuerySchema = z.object({
  billType: z.enum(['opd', 'lab', 'radiology', 'procedure', 'ipd_interim', 'ipd_final', 'emergency', 'daycare']).optional(),
  status: z.enum(['draft', 'unpaid', 'partially_paid', 'paid', 'settled', 'cancelled', 'refunded', 'all']).optional(),
  patientId: z.string().uuid().optional(),
  counterId: z.string().uuid().optional(),
  createdBy: z.string().uuid().optional(),
  search: z.string().optional(),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD').optional(),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD').optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type OpdConsultationBillingInput = z.infer<typeof opdConsultationBillingSchema>;
export type OrderServicesBillingInput = z.infer<typeof orderServicesBillingSchema>;
export type PreviewBillInput = z.infer<typeof previewBillSchema>;
export type IpdDepositInput = z.infer<typeof ipdDepositSchema>;
export type IpdEstimateInput = z.infer<typeof ipdEstimateSchema>;
export type IpdFinalBillInput = z.infer<typeof ipdFinalBillSchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
export type RefundPaymentInput = z.infer<typeof refundPaymentSchema>;
