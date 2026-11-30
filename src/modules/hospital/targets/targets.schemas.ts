import { z } from 'zod';

export const DoctorTargetParamsSchema = z.object({
  opd_visits_target: z.number().int().min(0).default(0),
  ipd_admissions_target: z.number().int().min(0).default(0),
  surgeries_target: z.number().int().min(0).default(0),
  revenue_target: z.number().min(0).default(0),
  incentive_percent: z.number().min(0).max(100).default(0),
  notes: z.string().optional(),
});

export const SetDoctorTargetSchema = z.object({
  doctorId: z.string().uuid(),
  periodMonth: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/, 'YYYY-MM or YYYY-MM-DD required'),
  targets: DoctorTargetParamsSchema,
});

export const QueryDoctorTargetsSchema = z.object({
  periodMonth: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/).optional(),
  doctorId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
});

export const QueryTargetRealisationSchema = z.object({
  periodMonth: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/).optional(),
  doctorId: z.string().uuid().optional(),
});
