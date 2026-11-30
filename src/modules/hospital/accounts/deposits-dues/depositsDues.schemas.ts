import { z } from 'zod';

export const ListDepositsQuerySchema = z.object({
  status: z.enum(['held', 'unrefunded']).default('held'),
  from: z.string().optional(),
  to: z.string().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const LowDepositQuerySchema = z.object({
  threshold: z.coerce.number().min(0).optional(),
  departmentId: z.string().uuid().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const ListRefundRequestsQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'all']).default('pending'),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const DecideRefundRequestSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  comment: z.string().trim().optional(),
  payoutMode: z.enum(['cash', 'bank_transfer']).default('cash'),
  bankAccountCode: z.string().trim().optional(),
});

export const MarkRefundBankPaidSchema = z.object({
  bankAccountCode: z.string().trim().min(1, 'Bank account code is required'),
  utrNumber: z.string().trim().min(1, 'UTR / reference number is required'),
  paidDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date format must be YYYY-MM-DD').default(() => new Date().toISOString().slice(0, 10)),
  remarks: z.string().trim().optional(),
});

export const ListCreditRequestsQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'all']).default('pending'),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const DecideCreditRequestSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  comment: z.string().trim().optional(),
  approvedCreditLimit: z.number().min(0).optional(),
});

export const ListDuesQuerySchema = z.object({
  ageing: z.enum(['0-30', '31-60', '61-90', '90+', 'all']).default('all'),
  encounterType: z.enum(['opd', 'ipd', 'emergency', 'daycare']).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const SendDueReminderSchema = z.object({
  channel: z.enum(['sms', 'whatsapp', 'both']).default('both'),
  customMessage: z.string().trim().optional(),
});

export const GenerateDueLinkSchema = z.object({
  expiresInDays: z.number().int().min(1).max(90).default(7),
});

export const WriteOffRequestSchema = z.object({
  reason: z.string().trim().min(5, 'Reason must be at least 5 characters'),
  notes: z.string().trim().optional(),
});

export const ListChequesQuerySchema = z.object({
  status: z.enum(['expected', 'received', 'deposited', 'cleared', 'bounced', 'all']).default('all'),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const DepositChequeSchema = z.object({
  bankAccountCode: z.string().trim().min(1, 'Bank account code is required'),
  depositDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(() => new Date().toISOString().slice(0, 10)),
});

export const ClearChequeSchema = z.object({
  clearanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(() => new Date().toISOString().slice(0, 10)),
});

export const BounceChequeSchema = z.object({
  bounceReason: z.string().trim().min(3, 'Bounce reason is required'),
  bounceCharges: z.number().min(0).default(0),
  notes: z.string().trim().optional(),
});
