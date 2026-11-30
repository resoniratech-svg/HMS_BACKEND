import { z } from 'zod';

export const OpenLedgerSchema = z.object({
  counterId: z.string().uuid('Counter ID must be a valid UUID'),
  shiftName: z.string().trim().min(2, 'Shift name required').max(30),
  openingBalance: z.number().min(0, 'Opening balance cannot be negative'),
  openingDenoms: z.record(z.string(), z.number()).optional().default({}),
  openingReceivedFrom: z.string().uuid().optional().nullable(),
  openingDifference: z.number().optional().default(0),
});

export const CloseLedgerSchema = z.object({
  countedClosing: z.number().min(0, 'Counted closing cash cannot be negative'),
  closingDenoms: z.record(z.string(), z.number()).default({}),
  differenceReason: z.string().trim().optional().nullable(),
});

export const PettyCashSchema = z.object({
  amount: z.number().positive('Amount must be greater than zero'),
  categoryCode: z.string().trim().optional().default('miscellaneous'),
  reason: z.string().trim().min(3, 'Reason must be at least 3 characters'),
  paidTo: z.string().trim().optional().nullable(),
  voucherNo: z.string().trim().optional().nullable(),
});

export const HandoverLedgerSchema = z.object({
  toAccounts: z.number().min(0, 'Amount handed over to accounts cannot be negative'),
  floatKept: z.number().min(0, 'Float kept in drawer cannot be negative'),
  nextLedgerId: z.string().uuid().optional().nullable(),
});

export const ListLedgersQuerySchema = z.object({
  counterId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  status: z.string().optional(),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
