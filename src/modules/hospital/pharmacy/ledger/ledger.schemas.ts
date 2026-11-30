import { z } from 'zod';

export const OpenShiftSchema = z.object({
  counterId: z.string().uuid(),
  shiftName: z.string().min(1).max(50),
  openingBalance: z.number().min(0),
  openingDenoms: z.record(z.string(), z.number()).optional(),
  openingReceivedFrom: z.string().max(100).optional().nullable(),
  openingDifference: z.number().optional(),
});

export const CloseShiftSchema = z.object({
  countedClosing: z.number().min(0),
  closingDenoms: z.record(z.string(), z.number()),
  differenceReason: z.string().max(255).optional().nullable(),
});

export const ShiftHandoverSchema = z.object({
  toAccounts: z.number().min(0),
  floatKept: z.number().min(0),
  nextLedgerId: z.string().uuid().optional(),
});

export const RecordEntrySchema = z.object({
  entryType: z.enum(['expenditure', 'adjustment', 'float_in', 'float_out', 'bank_deposit', 'other_receipt']),
  categoryCode: z.string().max(30).optional(),
  amount: z.number().positive(),
  direction: z.enum(['in', 'out']),
  reason: z.string().min(3).max(255),
  paidTo: z.string().max(100).optional(),
});

export type OpenShiftInput = z.infer<typeof OpenShiftSchema>;
export type CloseShiftInput = z.infer<typeof CloseShiftSchema>;
export type ShiftHandoverInput = z.infer<typeof ShiftHandoverSchema>;
export type RecordEntryInput = z.infer<typeof RecordEntrySchema>;
