import { z } from 'zod';

export const CreateStudySchema = z.object({
  order_ids: z.array(z.string().uuid()).min(1),
  procedure_code: z.string().optional(),
  procedure_name: z.string().optional(),
  modality: z.enum(['xray', 'ct', 'mri', 'usg', 'mammography', 'fluoroscopy', 'dexa', 'other']).optional(),
  body_part: z.string().optional(),
  side: z.enum(['left', 'right', 'bilateral', 'na']).optional(),
  walk_in: z.boolean().optional(),
});

export const ScheduleStudySchema = z.object({
  room_id: z.string().uuid(),
  machine_code: z.string().min(1).max(40),
  scheduled_start: z.string().datetime(),
});

export const RescheduleStudySchema = z.object({
  room_id: z.string().uuid().optional(),
  machine_code: z.string().min(1).max(40).optional(),
  scheduled_start: z.string().datetime(),
  reason: z.string().min(3),
});

export const CancelStudySchema = z.object({
  reason: z.string().min(3),
});

export const SendPreparationSchema = z.object({
  channels: z.array(z.enum(['sms', 'whatsapp', 'print'])).default(['sms']),
  custom_instructions: z.string().optional(),
});
