import { z } from 'zod';

export const CreateHandoverSchema = z.object({
  to_user_id: z.string().uuid('Incoming staff UUID is optional').optional().nullable(),
  shift_name: z.string().min(2, 'Shift name is required (e.g. Morning, Evening, Night)'),
  shift_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD format required').optional(),
  notes: z.string().optional(),
  critical_followups: z.array(z.string()).default([]),
  equipment_concerns: z.array(z.string()).default([]),
  custom_data: z.record(z.string(), z.any()).default({}),
});
export type CreateHandoverInput = z.infer<typeof CreateHandoverSchema>;

export const AcknowledgeHandoverSchema = z.object({
  notes: z.string().optional(),
});
export type AcknowledgeHandoverInput = z.infer<typeof AcknowledgeHandoverSchema>;
