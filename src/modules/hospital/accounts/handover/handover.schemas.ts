import { z } from 'zod';

export const CreateHandoverSchema = z.object({
  toUserId: z.string().uuid().optional(),
  shiftName: z.string().min(1, 'shiftName is required'),
  shiftDate: z.string().min(1, 'shiftDate is required'),
  cashLedgerId: z.string().uuid().optional(),
  expectedAmount: z.number().nonnegative(),
  countedAmount: z.number().nonnegative(),
  denominations: z.record(z.string(), z.number()).optional().default({}),
  differenceReason: z.string().optional(),
  notes: z.string().optional(),
});

export type CreateHandoverInput = z.infer<typeof CreateHandoverSchema>;

export const AcknowledgeHandoverSchema = z.object({
  notes: z.string().optional(),
});

export type AcknowledgeHandoverInput = z.infer<typeof AcknowledgeHandoverSchema>;

export const ListHandoversQuerySchema = z.object({
  status: z.enum(['pending', 'acknowledged']).optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(50).optional().default(20),
});

export type ListHandoversQueryInput = z.infer<typeof ListHandoversQuerySchema>;
