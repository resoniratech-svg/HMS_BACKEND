import { z } from 'zod';

export const declareDiversionSchema = z.object({
  reason: z.string().min(3, 'Reason must be at least 3 characters long').max(500),
  scope: z.enum(['all', 'trauma', 'stroke', 'icu', 'ct']).default('all'),
  diversionTo: z.array(z.string().max(120)).max(10).optional(),
  estimatedDurationHours: z
    .number()
    .min(0.5, 'Minimum diversion duration is 30 minutes (0.5h)')
    .max(4, 'Maximum ambulance diversion duration is 4 hours per regulatory guidelines'),
  emsNotified: z.boolean().default(false),
});

export type DeclareDiversionInput = z.infer<typeof declareDiversionSchema>;

export const liftDiversionSchema = z.object({
  outcomeNote: z.string().min(3, 'Outcome note must be at least 3 characters long').max(1000),
});

export type LiftDiversionInput = z.infer<typeof liftDiversionSchema>;
