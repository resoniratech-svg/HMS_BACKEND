import { z } from 'zod';

export const CreateHandoverSchema = z.object({
  toUserId: z.string().uuid('Valid user UUID required for recipient').optional(),
  shiftName: z.string().trim().optional().default('IT Shift'),
  notes: z.string().trim().optional(),
  watchItems: z.array(z.string().trim()).optional().default([]),
});

export const AcknowledgeHandoverSchema = z
  .object({
    note: z.string().trim().optional(),
  })
  .optional()
  .default({});
