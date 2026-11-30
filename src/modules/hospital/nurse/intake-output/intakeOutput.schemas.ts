import { z } from 'zod';

// Spec T3.1 observations.sub_type lists
export const INTAKE_SUB_TYPES = ['oral', 'iv', 'feed', 'blood'] as const;
export const OUTPUT_SUB_TYPES = ['urine', 'drain', 'vomit', 'stool', 'ng', 'other'] as const;

const common = {
  volumeMl: z.number().positive('Volume must be a positive number (mL)').max(10000, 'Volume above 10 litres is not a single entry'),
  recordedAt: z.string().datetime().optional(),
  downtimeEntry: z.boolean().optional(),
  note: z.string().max(200).optional(),
};

export const RecordIntakeSchema = z.object({
  body: z.object({
    subType: z.enum(['oral', 'iv', 'feed', 'blood', 'tpn', 'other']),
    ...common,
  }),
});

export const RecordOutputSchema = z.object({
  body: z.object({
    subType: z.enum(['urine', 'drain', 'vomit', 'stool', 'ng', 'dialysis', 'other']),
    character: z.string().max(80).optional(),
    ...common,
  }),
});

export const RecordIoSchema = z.object({
  body: z.discriminatedUnion('type', [
    z.object({ type: z.literal('intake'), subType: z.enum(INTAKE_SUB_TYPES), ...common }),
    z.object({ type: z.literal('output'), subType: z.enum(OUTPUT_SUB_TYPES), character: z.string().max(80).optional(), ...common }),
  ]),
});

export const IoBalanceQuerySchema = z.object({
  query: z.object({
    period: z.enum(['shift', '24h', 'today']).default('24h'),
  }),
});

export type RecordIntakeInput = z.infer<typeof RecordIntakeSchema>['body'];
export type RecordOutputInput = z.infer<typeof RecordOutputSchema>['body'];
export type RecordIoInput = z.infer<typeof RecordIoSchema>['body'];
