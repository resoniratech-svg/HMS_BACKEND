import { z } from 'zod';

export const OpdVitalsQueueQuerySchema = z.object({
  query: z.object({
    departmentId: z.string().uuid().optional(),
    doctorId: z.string().uuid().optional(),
    status: z.enum(['arrived', 'waiting', 'open', 'pending', 'done', 'all']).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD').optional(),
  }),
});

export const RecordOpdVitalsSchema = z.object({
  body: z.object({
    height: z.number().min(20).max(250).optional(),
    weight: z.number().min(0.5).max(400).optional(),
    bpSys: z.number().int().min(40).max(300).optional(),
    bpDia: z.number().int().min(20).max(200).optional(),
    pulse: z.number().int().min(20).max(250).optional(),
    temp: z.number().min(30).max(45).optional(),
    spo2: z.number().int().min(50).max(100).optional(),
    rr: z.number().int().min(4).max(60).optional(),
    pain: z.number().int().min(0).max(10).optional(),
    sugar: z.number().min(10).max(800).optional(),
    note: z.string().max(200).optional(),
    downtimeEntry: z.boolean().optional(),
  }),
});

export type RecordOpdVitalsInput = z.infer<typeof RecordOpdVitalsSchema>['body'];
