import { z } from 'zod';

export const COMPLAINT_CATEGORIES = [
  'billing',
  'waiting_time',
  'staff_behaviour',
  'cleanliness',
  'food',
  'care',
  'security',
  'other',
] as const;

export const COMPLAINANT_TYPES = ['patient', 'attendant', 'visitor', 'staff'] as const;
export const COMPLAINT_CHANNELS = ['desk', 'phone', 'in_person', 'feedback'] as const;
export const COMPLAINT_URGENCIES = ['low', 'medium', 'high', 'urgent'] as const;

export const listComplaintsQuerySchema = z.object({
  status: z.enum(['reported', 'under_review', 'resolved', 'closed', 'all']).default('all').optional(),
  category: z.enum(COMPLAINT_CATEGORIES).optional(),
  urgency: z.enum(COMPLAINT_URGENCIES).optional(),
  channel: z.enum(COMPLAINT_CHANNELS).optional(),
  page: z.coerce.number().min(1).default(1).optional(),
  limit: z.coerce.number().min(1).max(100).default(20).optional(),
});

export type ListComplaintsQuery = z.infer<typeof listComplaintsQuerySchema>;

export const registerComplaintSchema = z.object({
  complainantType: z.enum(COMPLAINANT_TYPES),
  complainantName: z.string().min(2, 'Name must be at least 2 characters').max(150),
  contact: z.string().max(50).optional(),
  category: z.enum(COMPLAINT_CATEGORIES),
  channel: z.enum(COMPLAINT_CHANNELS).default('in_person'),
  urgency: z.enum(COMPLAINT_URGENCIES).default('medium'),
  description: z.string().min(5, 'Description must be at least 5 characters'),
  patientId: z.string().uuid().optional(),
  encounterId: z.string().uuid().optional(),
  locationId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  assignedOwnerUserId: z.string().uuid().optional(),
  immediateAction: z.string().max(1000).optional(),
});

export type RegisterComplaintInput = z.infer<typeof registerComplaintSchema>;

export const resolveComplaintSchema = z.object({
  responseGiven: z.string().min(3, 'Response given must be provided').max(2000),
  satisfied: z.enum(['yes', 'no', 'unknown']).default('unknown'),
  status: z.enum(['resolved', 'closed']).default('resolved'),
});

export type ResolveComplaintInput = z.infer<typeof resolveComplaintSchema>;

export const escalateComplaintSchema = z.object({
  escalateTo: z.enum(['admin', 'quality']),
  reason: z.string().min(3, 'Reason must be at least 3 characters long').max(1000),
});

export type EscalateComplaintInput = z.infer<typeof escalateComplaintSchema>;
