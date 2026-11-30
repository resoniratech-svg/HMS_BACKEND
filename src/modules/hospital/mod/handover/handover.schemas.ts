import { z } from 'zod';

export const submitHandoverSchema = z.object({
  id: z.string().uuid().optional(),
  toUserId: z.string().uuid().optional(),
  shiftId: z.string().uuid().optional(),
  notes: z.string().min(5, 'Handover briefing notes required'),
  keyIssues: z.array(z.string()).default([]),
  criticalFollowups: z
    .array(
      z.object({
        item: z.string(),
        priority: z.enum(['normal', 'high', 'urgent']).default('normal'),
        area: z.string().optional(),
        deadline: z.string().optional(),
      }),
    )
    .default([]),
});

export type SubmitHandoverInput = z.infer<typeof submitHandoverSchema>;

export const acknowledgeHandoverSchema = z.object({
  notes: z.string().optional(),
});

export type AcknowledgeHandoverInput = z.infer<typeof acknowledgeHandoverSchema>;

export const listHandoversQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(['pending', 'acknowledged', 'escalated', 'all']).default('all'),
});

export type ListHandoversQuery = z.infer<typeof listHandoversQuerySchema>;
