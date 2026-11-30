import { z } from 'zod';

export const ReceiveBedSchema = z.object({
  body: z.object({
    encounterId: z.string().uuid('Valid encounter ID is required'),
    identity: z.object({
      identityMethod: z.enum(['scan', 'manual']),
      scannedValue: z.string().optional(),
    }),
  }),
});

export const TransferHandoverSchema = z.object({
  body: z.object({
    targetWardId: z.string().uuid('Target ward ID is required'),
    targetBedId: z.string().uuid().optional(),
    sbar: z.object({
      situation: z.string().min(1, 'Situation is required'),
      background: z.string().min(1, 'Background is required'),
      assessment: z.string().min(1, 'Assessment is required'),
      recommendation: z.string().min(1, 'Recommendation is required'),
    }),
    dripsAndRates: z.string().optional(),
    lastDoses: z.string().optional(),
    linesDrains: z.string().optional(),
    pendingResults: z.string().optional(),
    belongings: z.string().optional(),
    whatToWatch: z.string().optional(),
  }),
});

export const AcceptTransferSchema = z.object({
  body: z.object({
    targetBedId: z.string().uuid('Target bed ID is required'),
    reason: z.string().default('transfer_accepted'),
  }),
});

export type ReceiveBedInput = z.infer<typeof ReceiveBedSchema>['body'];
export type TransferHandoverInput = z.infer<typeof TransferHandoverSchema>['body'];
export type AcceptTransferInput = z.infer<typeof AcceptTransferSchema>['body'];
