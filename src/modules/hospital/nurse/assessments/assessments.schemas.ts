import { z } from 'zod';

export const RecordAssessmentSchema = z.object({
  body: z.object({
    assessmentType: z.enum([
      'admission',
      'fall_risk',
      'pressure_sore',
      'pain',
      'nutrition',
      'gcs',
      'general',
    ]),
    scores: z.record(z.string(), z.any()).default({}),
    findings: z.string().min(1, 'Findings are required'),
    plan: z.string().optional(),
    riskLevel: z.enum(['low', 'moderate', 'high', 'critical']).optional(),
  }),
});

export const RecordNursingNoteSchema = z.object({
  body: z.object({
    note: z.string().min(1, 'Note content is required'),
    shiftName: z.string().optional(),
    keyEvents: z.array(z.string()).optional(),
  }),
});

export type RecordAssessmentInput = z.infer<typeof RecordAssessmentSchema>['body'];
export type RecordNursingNoteInput = z.infer<typeof RecordNursingNoteSchema>['body'];
