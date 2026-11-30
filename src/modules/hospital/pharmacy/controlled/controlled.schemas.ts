import { z } from 'zod';

export const RecordControlledTransactionSchema = z.object({
  storeId: z.string().uuid(),
  itemId: z.string().uuid(),
  batchNo: z.string().min(1).max(40),
  transactionType: z.enum(['receipt', 'issue', 'waste', 'return']),
  quantity: z.number().positive(),
  patientId: z.string().uuid().optional(),
  doctorId: z.string().uuid().optional(),
  witnessToken: z.string().optional(),
  notes: z.string().max(500).optional(),
});

export const ReconcileDiscrepancySchema = z.object({
  storeId: z.string().uuid(),
  itemId: z.string().uuid(),
  shiftDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  shiftName: z.string().min(1).max(30).default('Day Shift'),
  countedBalance: z.number().min(0),
  actionNote: z.string().min(3).max(500),
});

export const GetControlledRegisterQuerySchema = z.object({
  storeId: z.string().uuid(),
  itemId: z.string().uuid().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  format: z.enum(['json', 'pdf']).optional().default('json'),
});

export type RecordControlledTransactionInput = z.input<typeof RecordControlledTransactionSchema>;
export type ReconcileDiscrepancyInput = z.input<typeof ReconcileDiscrepancySchema>;
export type GetControlledRegisterQueryInput = z.input<typeof GetControlledRegisterQuerySchema>;
