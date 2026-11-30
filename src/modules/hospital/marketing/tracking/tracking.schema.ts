import { z } from 'zod';

export const locationPointInputSchema = z.object({
  recordedAt: z.string().datetime().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyM: z.number().nonnegative().optional().nullable(),
  batteryPct: z.number().int().min(0).max(100).optional().nullable(),
  activity: z.enum(['still', 'walking', 'in_vehicle', 'unknown']).optional().nullable(),
});

export const ingestLocationPointsSchema = z.object({
  points: z.array(locationPointInputSchema).min(1).max(500),
});

export const routeQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional(),
});
