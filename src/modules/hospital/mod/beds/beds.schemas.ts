import { z } from 'zod';

export const bedBoardQuerySchema = z.object({
  departmentId: z.string().uuid().optional(),
  wardType: z.string().optional(),
  occupancyAlerts: z
    .enum(['true', 'false'])
    .transform((val) => val === 'true')
    .optional(),
  branchId: z.string().uuid().optional(),
});

export type BedBoardQuery = z.infer<typeof bedBoardQuerySchema>;

export const tempReleaseBedSchema = z.object({
  reason: z.string().min(3, 'Reason must be at least 3 characters long').max(500),
  clearanceNote: z.string().max(1000).optional(),
});

export type TempReleaseBedInput = z.infer<typeof tempReleaseBedSchema>;

export const expediteCleaningSchema = z.object({
  bedId: z.string().uuid(),
  priority: z.enum(['high', 'urgent']).default('urgent'),
  note: z.string().max(500).optional(),
});

export type ExpediteCleaningInput = z.infer<typeof expediteCleaningSchema>;

export const releaseReservedBedSchema = z.object({
  bedId: z.string().uuid().optional(),
  reason: z.string().min(3, 'Reason must be at least 3 characters long').max(500),
  force: z.boolean().default(false).optional(),
});

export type ReleaseReservedBedInput = z.infer<typeof releaseReservedBedSchema>;

export const declareCrisisSchema = z.object({
  actionsTaken: z.array(z.string()).default([]),
  notifyAdmin: z.boolean().default(true).optional(),
  note: z.string().max(1000).optional(),
});

export type DeclareCrisisInput = z.infer<typeof declareCrisisSchema>;
