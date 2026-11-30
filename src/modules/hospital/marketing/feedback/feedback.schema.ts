import { z } from 'zod';

export const feedbackTriggerEnum = z.enum(['opd_completed', 'discharge', 'manual']);
export const feedbackChannelEnum = z.enum(['sms', 'whatsapp', 'email', 'in_person']);
export const feedbackStatusEnum = z.enum(['requested', 'submitted', 'expired']);

export const ratingsSchema = z.object({
  overall: z.number().int().min(1).max(5),
  doctor: z.number().int().min(1).max(5).optional(),
  nursing: z.number().int().min(1).max(5).optional(),
  billing: z.number().int().min(1).max(5).optional(),
  cleanliness: z.number().int().min(1).max(5).optional(),
  food: z.number().int().min(1).max(5).optional(),
  waiting_time: z.number().int().min(1).max(5).optional(),
});

export const requestFeedbackSchema = z.object({
  encounterId: z.string().uuid('Encounter ID must be a valid UUID'),
  trigger: feedbackTriggerEnum.default('manual'),
  channel: feedbackChannelEnum.default('sms'),
}).passthrough();

export const submitFeedbackSchema = z.object({
  ratings: ratingsSchema,
  recommend: z.boolean(),
  comments: z.string().max(1000).optional().nullable(),
  contactConsent: z.boolean().optional().default(false),
}).passthrough();

export const approveTestimonialSchema = z.object({
  text: z.string().min(1).max(500).optional().default('Verified Patient Testimonial'),
  consentDocument: z.string().min(1, 'Consent document URL or path is required'),
  validUntil: z.string().optional(),
}).passthrough();

export const listFeedbackQuerySchema = z.object({
  status: feedbackStatusEnum.optional(),
  trigger: feedbackTriggerEnum.optional(),
  departmentId: z.string().uuid().optional(),
  minRating: z.coerce.number().int().min(1).max(5).optional(),
  maxRating: z.coerce.number().int().min(1).max(5).optional(),
  hasComplaint: z.coerce.boolean().optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
}).passthrough();
