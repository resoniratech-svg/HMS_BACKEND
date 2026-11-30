import { z } from 'zod';

export const InitiateRecallSchema = z.object({
  itemId: z.string().uuid(),
  batchNos: z.array(z.string().min(1).max(40)).min(1),
  source: z.enum(['manufacturer', 'regulator', 'internal']).default('manufacturer'),
  reason: z.string().min(5).max(1000),
  noticeFile: z
    .object({
      fileId: z.string().uuid().optional(),
      fileName: z.string().optional(),
      fileUrl: z.string().optional(),
    })
    .optional(),
});

export const CloseRecallSchema = z.object({
  actionTaken: z.enum(['returned_to_supplier', 'destroyed', 'released']),
  notes: z.string().min(3).max(500),
});

export type InitiateRecallInput = z.input<typeof InitiateRecallSchema>;
export type CloseRecallInput = z.input<typeof CloseRecallSchema>;
