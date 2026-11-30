import { z } from 'zod';
import { TICKET_CATEGORIES } from '../../config/constants';

export const CreateTicketSchema = z.object({
  hospitalId: z.string().uuid(),
  subject: z.string().min(1).max(200),
  description: z.string().min(1),
  category: z.enum(TICKET_CATEGORIES),
  priority: z.enum(['low', 'medium', 'high', 'critical']),
  raisedByName: z.string().max(120).optional(),
  raisedByContact: z.string().max(160).optional(),
});

export const UpdateTicketSchema = z.object({
  assignedTo: z.string().uuid().nullable().optional(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  status: z.enum(['open', 'in_progress', 'waiting_on_hospital', 'resolved', 'closed']).optional(),
});

export const AddMessageSchema = z.object({
  kind: z.enum(['reply', 'internal']).optional().default('reply'),
  text: z.string().min(1).optional(),
  message: z.string().min(1).optional(),
}).transform((data) => ({
  kind: data.kind ?? 'reply',
  text: data.text ?? data.message ?? '',
})).refine((data) => data.text.length > 0, {
  message: 'Message text is required (provide text or message)',
  path: ['text'],
});

export const AccessRequestSchema = z.object({
  reason: z.string().min(1),
  hours: z.number().int().min(1).max(8),
});

export const TicketFilterSchema = z.object({
  search: z.string().optional(),
  hospitalId: z.string().uuid().optional(),
  status: z.string().optional(),
  priority: z.string().optional(),
  assignedTo: z.string().uuid().optional(),
  slaBreached: z.enum(['true', 'false']).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const AccessDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  remarks: z.string().max(500).optional(),
});

export type CreateTicketInput = z.infer<typeof CreateTicketSchema>;
export type UpdateTicketInput = z.infer<typeof UpdateTicketSchema>;
export type AddMessageInput = z.infer<typeof AddMessageSchema>;
export type AccessRequestInput = z.infer<typeof AccessRequestSchema>;
export type TicketFilterInput = z.infer<typeof TicketFilterSchema>;
export type AccessDecisionInput = z.infer<typeof AccessDecisionSchema>;
