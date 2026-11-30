import { z } from 'zod';

export const PrescriptionQueueQuerySchema = z.object({
  storeId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  doctorId: z.string().uuid().optional(),
  search: z.string().optional(),
  urgency: z.enum(['stat', 'normal', 'all']).optional(),
  status: z.enum(['pending', 'partial', 'dispensed', 'queried', 'stat', 'all']).optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

export const QueryDoctorSchema = z.object({
  question: z.string().min(3).max(500),
  reason: z.enum(['dose_unusual', 'allergy_conflict', 'stock_unavailable', 'interaction', 'other']),
});

export const AnswerQuerySchema = z.object({
  answer: z.string().min(2).max(500),
  newStatus: z.enum(['pending', 'modified', 'cancelled']).optional().default('pending'),
});

export type PrescriptionQueueQueryInput = z.infer<typeof PrescriptionQueueQuerySchema>;
export type QueryDoctorInput = z.infer<typeof QueryDoctorSchema>;
export type AnswerQueryInput = z.infer<typeof AnswerQuerySchema>;
