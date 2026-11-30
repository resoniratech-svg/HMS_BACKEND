import { z } from 'zod';

export const OpenMainLedgerSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format').optional(),
  openingCounted: z.number().min(0, 'Opening counted cash must be non-negative'),
  openingDenoms: z.record(z.string(), z.number()).optional(),
  branchId: z.string().uuid().optional(),
});

export const ReceiveHandoverSchema = z.object({
  counted: z.number().min(0, 'Counted handover amount must be non-negative'),
  denominations: z.record(z.string(), z.number()).optional(),
  differenceReason: z.string().optional(),
});

export const PettyCashSchema = z.object({
  category: z.string().min(2, 'Category is required'),
  amount: z.number().positive('Amount must be positive'),
  paidTo: z.string().min(2, 'Payee name is required'),
  reason: z.string().min(3, 'Reason / purpose is required'),
  attachment: z.record(z.string(), z.any()).optional(),
});

export const FloatToCounterSchema = z.object({
  counterId: z.string().uuid('Valid counter ID is required'),
  amount: z.number().positive('Float amount must be positive'),
  notes: z.string().optional(),
});

export const OtherReceiptSchema = z.object({
  category: z.string().min(2, 'Category is required'),
  amount: z.number().positive('Receipt amount must be positive'),
  reason: z.string().min(3, 'Reason / source is required'),
  receivedFrom: z.string().optional(),
});

export const BankDepositSchema = z.object({
  bankAccountCode: z.string().min(2, 'Bank account code is required'),
  amount: z.number().positive('Deposit amount must be positive'),
  slipNo: z.string().min(1, 'Deposit slip number is required'),
  attachment: z.record(z.string(), z.any()).optional(),
});

export const CloseMainLedgerSchema = z.object({
  counted: z.number().min(0, 'Counted physical cash is required'),
  denominations: z.record(z.string(), z.number()),
  closingNotes: z.string().optional(),
});
