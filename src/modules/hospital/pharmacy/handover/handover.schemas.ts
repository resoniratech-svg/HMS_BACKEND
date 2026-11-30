import { z } from 'zod';

export const CreateHandoverSchema = z.object({
  storeId: z.string().min(1).max(50),
  toUserId: z.string().min(1).max(50),
  shiftDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(() => new Date().toISOString().slice(0, 10)),
  shiftName: z.string().min(1).max(50).default('Day Shift'),
  cashDrawer: z
    .object({
      countedCash: z.number().min(0),
      systemCash: z.number().min(0).optional(),
      notes: z.string().max(255).optional(),
    })
    .optional(),
  controlledDrugs: z
    .array(
      z.object({
        itemId: z.string().min(1).max(50),
        itemName: z.string().min(1),
        countedQty: z.number().min(0),
        systemQty: z.number().min(0).optional(),
        discrepancyNotes: z.string().max(255).optional(),
      })
    )
    .optional()
    .default([]),
  pendingPrescriptionsCount: z.number().int().min(0).default(0),
  notes: z.string().max(1000).optional(),
});

export const AcknowledgeHandoverSchema = z.object({
  handoverId: z.string().min(1).max(50),
  acceptedNotes: z.string().max(500).optional(),
  discrepanciesFlagged: z.string().max(500).optional(),
});

export type CreateHandoverInput = z.input<typeof CreateHandoverSchema>;
export type AcknowledgeHandoverInput = z.input<typeof AcknowledgeHandoverSchema>;
