import { z } from 'zod';

export const listModLogQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  shiftId: z.string().uuid().optional(),
  entryType: z
    .enum([
      'shift_event',
      'code',
      'escalation',
      'approval',
      'complaint',
      'incident',
      'bed_action',
      'staff_action',
      'diversion',
      'emergency_mode',
      'round',
      'call',
      'note',
      'handover',
    ])
    .optional(),
  status: z.enum(['active', 'done', 'all']).optional(),
  area: z.string().optional(),
  search: z.string().optional(),
});

export type ListModLogQuery = z.infer<typeof listModLogQuerySchema>;

export const exportModLogQuerySchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  shiftId: z.string().uuid().optional(),
  entryType: z.string().optional(),
  status: z.enum(['active', 'done', 'all']).optional(),
  area: z.string().optional(),
});

export type ExportModLogQuery = z.infer<typeof exportModLogQuerySchema>;
