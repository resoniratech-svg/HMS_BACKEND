import { z } from 'zod';

export const StatementUploadSchema = z.object({
  bankAccountCode: z.string().min(1, 'Bank account code is required'),
  format: z.enum(['csv', 'excel', 'json']).default('csv'),
  rawContent: z.string().optional(),
  rows: z
    .array(
      z.object({
        date: z.string(),
        description: z.string().optional().default(''),
        reference: z.string().optional(),
        debit: z.number().nonnegative().optional().default(0),
        credit: z.number().nonnegative().optional().default(0),
        amount: z.number().optional(),
        charges: z.number().optional().default(0),
      })
    )
    .optional(),
  importBatch: z.string().optional(),
});

export type StatementUploadInput = z.infer<typeof StatementUploadSchema>;

export const AutoMatchSchema = z.object({
  bankAccountCode: z.string().optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  toleranceDays: z.number().int().min(0).max(14).optional().default(3),
  mdrTolerancePct: z.number().min(0).max(10).optional().default(3.0),
});

export type AutoMatchInput = z.infer<typeof AutoMatchSchema>;

export const ManualMatchSchema = z.object({
  targetEntity: z.enum(['payment', 'payment_out', 'cash_ledger_entry', 'bank_item']),
  targetId: z.string().uuid(),
  charges: z.number().nonnegative().optional().default(0),
  notes: z.string().optional(),
});

export type ManualMatchInput = z.infer<typeof ManualMatchSchema>;

export const ListBankItemsSchema = z.object({
  bankAccountCode: z.string().optional(),
  status: z.enum(['expected', 'deposited', 'matched', 'cleared', 'bounced', 'unmatched']).optional(),
  itemType: z.string().optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(20),
});

export type ListBankItemsInput = z.infer<typeof ListBankItemsSchema>;

export const ReconciliationSummarySchema = z.object({
  bankAccountCode: z.string().min(1, 'bankAccountCode is required'),
  asOfDate: z.string().optional(),
});

export type ReconciliationSummaryInput = z.infer<typeof ReconciliationSummarySchema>;
