import { z } from 'zod';

export const leadSourceEnum = z.enum([
  'phone',
  'walk_in',
  'website',
  'whatsapp',
  'camp',
  'partner',
  'corporate',
  'social',
  'other',
]);

export const leadStatusEnum = z.enum([
  'new',
  'contacted',
  'interested',
  'appointment_requested',
  'appointment_booked',
  'visited',
  'not_interested',
  'closed',
  'open',
  'active',
  'all',
]);

export const createLeadSchema = z.object({
  name: z.string().min(2).max(150),
  mobile: z.string().min(8).max(15),
  villageCity: z.string().max(80).optional().nullable(),
  interest: z.string().max(200).optional().nullable(),
  source: leadSourceEnum,
  sourceRef: z.any().optional().nullable(),
  consentMessages: z.boolean().optional().default(false),
  assignedTo: z.string().uuid().optional().nullable(),
  notes: z.string().optional().nullable(),
  nextFollowupAt: z.string().datetime().optional().nullable(),
});

export const updateLeadSchema = z.object({
  name: z.string().min(2).max(150).optional(),
  mobile: z.string().min(8).max(15).optional(),
  villageCity: z.string().max(80).optional().nullable(),
  interest: z.string().max(200).optional().nullable(),
  consentMessages: z.boolean().optional(),
  assignedTo: z.string().uuid().optional().nullable(),
  nextFollowupAt: z.string().datetime().optional().nullable(),
});

export const recordFollowupSchema = z.object({
  contactMode: z.enum(['phone', 'whatsapp', 'in_person', 'email']),
  notes: z.string().min(1, 'Followup notes are required'),
  newStatus: leadStatusEnum.optional(),
  nextFollowupAt: z.string().datetime().optional().nullable(),
});

export const requestAppointmentSchema = z.object({
  preferredDoctorSpeciality: z.string().optional().nullable(),
  preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  notes: z.string().optional().nullable(),
}).passthrough();

export const closeLeadSchema = z.object({
  status: z.enum(['not_interested', 'closed', 'visited']),
  reason: z.string().min(1, 'Reason is required to close lead'),
});

export const listLeadsQuerySchema = z.object({
  status: leadStatusEnum.optional(),
  source: leadSourceEnum.optional(),
  assignedTo: z.string().uuid().optional(),
  search: z.string().optional(),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).optional(),
});
