import { z } from 'zod';

export const DraftReportSchema = z.object({
  study_id: z.string().uuid().optional(),
  studyId: z.string().uuid().optional(),
  technique: z.string().optional(),
  comparison: z.string().optional(),
  comparison_study_ids: z.array(z.string().uuid()).optional(),
  findings: z.string().optional(),
  impression: z.string().default(''),
  recommendations: z.string().optional(),
  measurements: z.record(z.string(), z.any()).optional(),
  template_id: z.string().uuid().optional(),
  is_critical: z.boolean().default(false),
});
export type DraftReportInput = z.infer<typeof DraftReportSchema>;

export const AddendumSchema = z.object({
  text: z.string().min(5, 'Addendum text must be at least 5 characters'),
});
export type AddendumInput = z.infer<typeof AddendumSchema>;

export const AmendReportSchema = z.object({
  reason: z.string().min(5, 'Detailed reason for amending the report is required'),
  technique: z.string().optional(),
  comparison: z.string().optional(),
  findings: z.string().optional(),
  impression: z.string().min(1, 'Amended impression is required'),
  recommendations: z.string().optional(),
  measurements: z.record(z.string(), z.any()).optional(),
  is_critical: z.boolean().optional(),
});
export type AmendReportInput = z.infer<typeof AmendReportSchema>;

export const CriticalCallSchema = z
  .object({
    called_to_user_id: z.string().uuid().optional(),
    called_to_name: z.string().optional(),
    informed_doctor_name: z.string().optional(),
    called_to_phone: z.string().optional(),
    informed_doctor_phone: z.string().optional(),
    read_back_confirmed: z.literal(true, {
      message: 'Verbal read-back confirmation is mandatory for critical radiology findings',
    }),
    notes: z.string().optional(),
    findings_communicated: z.string().optional(),
  })
  .refine((data) => data.called_to_name || data.informed_doctor_name, {
    message: 'Name of the clinician notified is required',
    path: ['called_to_name'],
  })
  .refine((data) => data.notes || data.findings_communicated, {
    message: 'Clinical documentation of the critical call is required',
    path: ['notes'],
  });
export type CriticalCallInput = z.infer<typeof CriticalCallSchema>;

export const CriticalAckSchema = z.object({
  notes: z.string().optional(),
});
export type CriticalAckInput = z.infer<typeof CriticalAckSchema>;
