import { z } from 'zod';

export const IT_TICKET_CATEGORIES = [
  'printer',
  'computer',
  'tablet',
  'scanner',
  'network',
  'login',
  'software',
  'integration',
  'queue_screen',
  'other',
] as const;

export type ItTicketCategory = (typeof IT_TICKET_CATEGORIES)[number];

export const IT_TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type ItTicketPriority = (typeof IT_TICKET_PRIORITIES)[number];

export const IT_TICKET_STATUSES = [
  'pending',
  'assigned',
  'in_progress',
  'waiting_user',
  'waiting_vendor',
  'waiting_platform',
  'resolved',
  'closed',
  'reopened',
  'cancelled',
] as const;
export type ItTicketStatus = (typeof IT_TICKET_STATUSES)[number];

// Helper to normalize category strings (e.g. "network / internet" -> "network")
export function normalizeCategory(val: string): ItTicketCategory {
  const clean = val.toLowerCase().trim();
  if (clean.includes('printer')) return 'printer';
  if (clean.includes('computer') || clean.includes('desktop') || clean.includes('laptop')) return 'computer';
  if (clean.includes('tablet') || clean.includes('phone')) return 'tablet';
  if (clean.includes('scanner')) return 'scanner';
  if (clean.includes('network') || clean.includes('internet') || clean.includes('wifi')) return 'network';
  if (clean.includes('login') || clean.includes('password') || clean.includes('auth')) return 'login';
  if (clean.includes('software') || clean.includes('bug') || clean.includes('error')) return 'software';
  if (clean.includes('integration') || clean.includes('interface') || clean.includes('analyser') || clean.includes('pacs')) return 'integration';
  if (clean.includes('screen') || clean.includes('queue')) return 'queue_screen';
  if ((IT_TICKET_CATEGORIES as readonly string[]).includes(clean)) return clean as ItTicketCategory;
  return 'other';
}

const CategorySchema = z.string().transform((val) => normalizeCategory(val));

export const CreateTicketByItSchema = z.object({
  category: CategorySchema,
  title: z.string().trim().min(1, 'Title or subject is required').max(200).optional(),
  subject: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().min(1, 'Description is required'),
  priority: z.enum(IT_TICKET_PRIORITIES).optional(),
  deviceId: z.string().uuid().optional(),
  locationId: z.string().uuid().optional(),
  raisedBy: z.string().uuid().optional(),
  assignedUserId: z.string().uuid().optional(),
  attachments: z.array(z.string()).optional().default([]),
});

export const CreateTicketSelfServiceSchema = z.object({
  category: CategorySchema,
  title: z.string().trim().min(1).max(200).optional(),
  subject: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().min(1, 'Description is required'),
  deviceId: z.string().uuid().optional(),
  locationId: z.string().uuid().optional(),
  attachments: z.array(z.string()).optional().default([]),
});

export const FilterTicketsSchema = z.object({
  status: z.string().optional(),
  priority: z.string().optional(),
  category: z.string().optional(),
  assigned: z.string().optional(),
  location: z.string().optional(),
  deviceId: z.string().optional(),
  q: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(25),
});

export const AssignTicketSchema = z.object({
  userId: z.string().uuid('Valid user UUID required for assignment'),
});

export const AddCommentSchema = z.object({
  text: z.string().trim().min(1, 'Comment text is required'),
  visibleToRaiser: z.boolean().optional().default(true),
  attachments: z.array(z.string()).optional().default([]),
});

export const SelfServiceCommentSchema = z.object({
  text: z.string().trim().min(1, 'Comment text is required'),
  attachments: z.array(z.string()).optional().default([]),
});

export const UpdateStatusSchema = z.object({
  status: z.enum(IT_TICKET_STATUSES),
  note: z.string().trim().optional(),
});

export const LinkDeviceSchema = z.object({
  deviceId: z.string().uuid('Valid device UUID required'),
  markDown: z.boolean().optional().default(false),
});

export const EscalatePlatformSchema = z.object({
  summary: z.string().trim().min(1, 'Escalation summary is required'),
  description: z.string().trim().optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
});

export const ResolveTicketSchema = z.object({
  resolution: z.string().trim().min(5, 'Resolution details must be at least 5 characters'),
});

export const ReopenTicketSchema = z.object({
  reason: z.string().trim().min(3, 'Reopen reason must be at least 3 characters'),
});

export const UpdateTicketSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  subject: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().min(1).optional(),
  category: CategorySchema.optional(),
  priority: z.enum(IT_TICKET_PRIORITIES).optional(),
  locationId: z.string().uuid().optional().nullable(),
  deviceId: z.string().uuid().optional().nullable(),
});

export const CancelTicketSchema = z.object({
  reason: z.string().trim().optional(),
});

