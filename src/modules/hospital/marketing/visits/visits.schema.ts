import { z } from 'zod';

export const visitPurposeEnum = z.enum([
  'new_partner',
  'relationship',
  'camp_planning',
  'follow_up',
  'complaint',
  'corporate',
  'other',
]);

export const visitStatusEnum = z.enum([
  'planned',
  'in_progress',
  'done',
  'missed',
  'cancelled',
]);

export const planVisitSchema = z.object({
  partnerId: z.string().uuid().optional().nullable(),
  village: z.string().max(80).optional().nullable(),
  plannedDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
    .optional(),
  purpose: visitPurposeEnum,
  notes: z.string().optional().nullable(),
  clientRef: z.string().max(64).optional().nullable(),
});

export const arriveVisitSchema = z.object({
  arrivedAt: z.string().datetime().optional(),
  geo: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      accuracy_m: z.number().optional().nullable(),
    })
    .optional()
    .nullable(),
});

export const completeVisitSchema = z.object({
  leftAt: z.string().datetime().optional(),
  geo: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      accuracy_m: z.number().optional().nullable(),
    })
    .optional()
    .nullable(),
  peopleMet: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  outcome: z.string().optional().nullable(),
  nextVisitDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'nextVisitDate must be YYYY-MM-DD')
    .optional()
    .nullable(),
  photos: z.array(z.string()).optional(),
});

export const cancelVisitSchema = z.object({
  reason: z.string().min(1, 'Cancellation reason is required'),
});

export const offlineSyncVisitItemSchema = z.object({
  clientRef: z.string().min(1).max(64),
  partnerId: z.string().uuid().optional().nullable(),
  village: z.string().max(80).optional().nullable(),
  plannedDate: z.string().optional().nullable(),
  purpose: visitPurposeEnum,
  status: visitStatusEnum.optional().default('done'),
  arrivedAt: z.string().datetime().optional().nullable(),
  leftAt: z.string().datetime().optional().nullable(),
  geo: z.any().optional().nullable(),
  peopleMet: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  outcome: z.string().optional().nullable(),
  nextVisitDate: z.string().optional().nullable(),
  photos: z.array(z.string()).optional(),
});

export const syncVisitsSchema = z.object({
  visits: z.array(offlineSyncVisitItemSchema).min(1).max(100),
});

export const listVisitsQuerySchema = z.object({
  partnerId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  status: visitStatusEnum.optional(),
  plannedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
