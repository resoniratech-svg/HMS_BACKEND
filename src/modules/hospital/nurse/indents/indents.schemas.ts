import { z } from 'zod';

export const CreateIndentSchema = z.object({
  body: z.object({
    fromLocationId: z.string().uuid(), // Ward store location
    toLocationId: z.string().uuid(),   // Pharmacy or central store location
    priority: z.enum(['routine', 'urgent', 'stat']).default('routine'),
    lines: z.array(
      z.object({
        itemId: z.string().uuid(),
        quantity: z.number().positive(),
        medicationOrderId: z.string().uuid().optional(),
        encounterId: z.string().uuid().optional(),
        remarks: z.string().optional(),
      }),
    ).min(1, 'At least one line item is required'),
  }),
});

export const IndentListQuerySchema = z.object({
  query: z.object({
    status: z.string().optional(),
    ward: z.string().uuid().optional(),
    mine: z.enum(['true', 'false']).optional(),
  }),
});

export const ReturnMedicinesSchema = z.object({
  body: z.object({
    encounterId: z.string().uuid(),
    fromLocationId: z.string().uuid(), // Ward store
    toLocationId: z.string().uuid(),   // Pharmacy
    lines: z.array(
      z.object({
        itemId: z.string().uuid(),
        quantity: z.number().positive(),
        medicationOrderId: z.string().uuid().optional(),
        reason: z.string().min(1, 'Reason for return is required'),
      }),
    ).min(1, 'At least one return item is required'),
  }),
});

// The rate is resolved on the server from the tariff; any client rate is ignored
export const UseConsumableSchema = z.object({
  body: z.object({
    encounterId: z.string().uuid(),
    wardLocationId: z.string().uuid(),
    itemId: z.string().uuid(),
    quantity: z.number().positive(),
    batchNo: z.string().optional(),
  }),
});

export type CreateIndentInput = z.input<typeof CreateIndentSchema>['body'];
export type ReturnMedicinesInput = z.infer<typeof ReturnMedicinesSchema>['body'];
export type UseConsumableInput = z.infer<typeof UseConsumableSchema>['body'];
