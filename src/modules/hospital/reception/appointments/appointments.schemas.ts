import { z } from 'zod';

export const VisitKindEnum = z.enum(['new', 'follow_up', 'free_follow_up']);
export const ChannelEnum = z.enum(['front_desk', 'phone', 'online', 'walk_in', 'teleconsult']);
export const AppointmentStatusEnum = z.enum(['booked', 'confirmed', 'arrived', 'in_consult', 'completed', 'no_show', 'cancelled']);

export const GetDoctorSlotsQuerySchema = z.object({
  doctorId: z.string().uuid('Doctor ID must be a valid UUID'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
});

export const BookAppointmentSchema = z.object({
  patientId: z.string().uuid('Patient ID must be a valid UUID'),
  doctorId: z.string().uuid('Doctor ID must be a valid UUID'),
  departmentId: z.string().uuid('Department ID must be a valid UUID').optional().nullable(),
  branchId: z.string().uuid('Branch ID must be a valid UUID').optional().nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in HH:mm format'),
  slotMinutes: z.number().int().min(5).max(120).default(15),
  visitKind: VisitKindEnum.default('new'),
  channel: ChannelEnum.default('front_desk'),
  priority: z.enum(['routine', 'urgent', 'normal']).default('routine').transform((v) => (v === 'normal' ? 'routine' : v)),
  overrideOverbook: z.boolean().default(false),
  notes: z.string().optional(),
  payer: z.record(z.string(), z.any()).optional().default({ type: 'cash' }),
  referral: z.record(z.string(), z.any()).optional().default({ type: 'self' }),
});

export const RescheduleAppointmentSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in HH:mm format'),
  reason: z.string().trim().min(3, 'Reschedule reason is required'),
  overrideOverbook: z.boolean().default(false),
});

export const CancelAppointmentSchema = z.object({
  reason: z.enum(['patient_request', 'doctor_unavailable', 'wrong_booking', 'emergency_reschedule', 'other']),
  notes: z.string().trim().optional(),
});

export const MarkArrivedSchema = z.object({
  counterRoom: z.string().optional(),
  priority: z.enum(['routine', 'urgent', 'normal', 'emergency']).optional().transform((v) => (v === 'normal' ? 'routine' : v)),
});

export const ListAppointmentsQuerySchema = z.object({
  doctorId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  patientId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.string().optional(),
  channel: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const RemindersListQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  doctorId: z.string().uuid().optional(),
});
