import { z } from 'zod';

export const startDutySchema = z.object({
  consent: z
    .object({
      tracking_consent: z.boolean().default(true),
      battery_pct: z.number().int().min(0).max(100).optional().nullable(),
    })
    .optional()
    .default({ tracking_consent: true }),
  startGeo: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      accuracy_m: z.number().nonnegative().optional().nullable(),
      address: z.string().optional().nullable(),
    })
    .optional()
    .nullable(),
  startLat: z.number().min(-90).max(90).optional(),
  startLng: z.number().min(-180).max(180).optional(),
  plannedVisits: z.array(z.string()).optional(),
  batteryPct: z.number().int().min(0).max(100).optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
});

export const endDutySchema = z.object({
  endGeo: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      accuracy_m: z.number().nonnegative().optional().nullable(),
      address: z.string().optional().nullable(),
    })
    .optional()
    .nullable(),
  endLat: z.number().min(-90).max(90).optional(),
  endLng: z.number().min(-180).max(180).optional(),
  summary: z.string().optional(),
  batteryPct: z.number().int().min(0).max(100).optional().nullable(),
  endMode: z.enum(['manual', 'auto', 'admin']).optional().default('manual'),
});

