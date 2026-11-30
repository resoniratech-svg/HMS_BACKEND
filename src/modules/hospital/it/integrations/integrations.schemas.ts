import { z } from 'zod';

export const IntegrationParamSchema = z.enum([
  'lab_interfaces',
  'pacs',
  'hr',
  'notifications',
  'payments',
  'abdm',
  // Support aliases used in integration_events table
  'lab_analyser',
  'attendance',
  'sms',
  'whatsapp',
  'email',
  'payment_gateway',
]);

export const FilterIntegrationEventsSchema = z.object({
  status: z.enum(['all', 'success', 'failure', 'pending', 'retrying']).optional().default('all'),
  source: z.string().trim().optional(),
  event: z.string().trim().optional(),
  from: z.string().datetime({ offset: true }).optional().or(z.string().date().optional()),
  to: z.string().datetime({ offset: true }).optional().or(z.string().date().optional()),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const RotateKeySchema = z.object({
  overlap_minutes: z.coerce.number().int().min(5).max(2880).default(1440),
});

export const UpdateAllowedIpsSchema = z.object({
  allowed_ips: z.array(z.string().trim().min(1)).min(0),
});

export const RaisePlatformTicketSchema = z.object({
  subject: z.string().trim().min(5, 'Subject must be at least 5 characters').max(200),
  description: z.string().trim().min(10, 'Detailed description is required (min 10 characters)'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('high'),
  hospital_task_id: z.string().uuid().optional(),
});
