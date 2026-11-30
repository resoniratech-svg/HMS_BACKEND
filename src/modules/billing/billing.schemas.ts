import { z } from 'zod';

const dateInput = z.string().refine((val) => !isNaN(Date.parse(val)), {
  message: 'Invalid date or ISO timestamp',
}).transform((val) => val.split('T')[0]);

// Fields left out get the spec 7.2 defaults on the server: plan and cycle from the hospital,
// amount from the plan price, period from the cycle, GST % and payment terms from Settings
const InvoiceFields = z.object({
  hospitalId: z.string().uuid(),
  planId: z.string().uuid().optional(),
  billingCycle: z.enum(['monthly', 'yearly']).optional(),
  periodFrom: dateInput.optional(),
  periodTo: dateInput.optional(),
  amount: z.number().min(0).optional(),
  amountReason: z.string().max(500).optional(),
  discount: z.number().min(0).default(0),
  discountReason: z.string().max(500).optional(),
  gstPercent: z.number().min(0).max(100).optional(),
  dueDate: dateInput.optional(),
  notes: z.string().optional(),
  description: z.string().optional(),
  isDraft: z.boolean().default(true),
});

export const CreateInvoiceSchema = InvoiceFields
  .refine((d) => !d.discount || !!d.discountReason, { message: 'A reason is required for a discount', path: ['discountReason'] })
  .refine((d) => d.amount === undefined || d.discount <= d.amount, { message: 'Discount cannot exceed the amount', path: ['discount'] })
  .refine((d) => !d.periodFrom || !d.periodTo || d.periodTo >= d.periodFrom, { message: 'Period to must be on or after period from', path: ['periodTo'] });

export const UpdateInvoiceSchema = InvoiceFields.partial().omit({ hospitalId: true, isDraft: true });

const paymentModeEnum = z.enum(['upi', 'bank_transfer', 'cheque', 'card', 'cash', 'gateway']);

export const RecordPaymentSchema = z.object({
  paymentDate: z.string().optional().default(() => new Date().toISOString().slice(0, 10)),
  amount: z.number().positive(),
  mode: paymentModeEnum.optional(),
  paymentMode: z.string().optional(),
  referenceNo: z.string().optional(),
  referenceNumber: z.string().optional(),
  remarks: z.string().optional(),
  notes: z.string().optional(),
}).transform((data) => {
  let mode = data.mode;
  if (!mode && data.paymentMode) {
    const rawMode = data.paymentMode.toLowerCase();
    if (['neft', 'rtgs', 'imps', 'bank_transfer', 'transfer'].includes(rawMode)) mode = 'bank_transfer';
    else if (rawMode === 'upi') mode = 'upi';
    else if (rawMode === 'cheque' || rawMode === 'check') mode = 'cheque';
    else if (rawMode === 'card') mode = 'card';
    else if (rawMode === 'cash') mode = 'cash';
    else if (rawMode === 'gateway' || rawMode === 'online') mode = 'gateway';
    else mode = rawMode as any;
  }
  return {
    paymentDate: data.paymentDate,
    amount: data.amount,
    mode: mode ?? 'bank_transfer',
    referenceNo: data.referenceNo ?? data.referenceNumber,
    remarks: data.remarks ?? data.notes,
  };
}).refine((d) => d.mode === 'cash' || !!d.referenceNo, {
  message: 'Reference number required unless payment mode is cash',
  path: ['referenceNo'],
});

export const CancelInvoiceSchema = z.object({
  reason: z.string().min(1, 'Reason required'),
});

export const GenerateRenewalsSchema = z.object({
  daysAhead: z.number().int().min(1).max(90).default(30),
});

export const InvoiceFilterSchema = z.object({
  search: z.string().optional(),
  status: z.string().optional(),
  hospitalId: z.string().optional(),
  planId: z.string().optional(),
  periodFrom: z.string().optional(),
  periodTo: z.string().optional(),
  dueDateFrom: z.string().optional(),
  dueDateTo: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.string().optional().default('createdAt'),
  order: z.enum(['asc', 'desc']).optional().default('desc'),
});

export type CreateInvoiceInput = z.infer<typeof CreateInvoiceSchema>;
export type UpdateInvoiceInput = z.infer<typeof UpdateInvoiceSchema>;
export type RecordPaymentInput = z.infer<typeof RecordPaymentSchema>;
export type CancelInvoiceInput = z.infer<typeof CancelInvoiceSchema>;
export type GenerateRenewalsInput = z.infer<typeof GenerateRenewalsSchema>;
export type InvoiceFilterInput = z.infer<typeof InvoiceFilterSchema>;
