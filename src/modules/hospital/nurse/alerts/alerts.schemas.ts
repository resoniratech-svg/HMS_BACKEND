import { z } from 'zod';

export const AcknowledgeAlertSchema = z.object({
  body: z.object({
    actionNote: z.string().optional(),
  }),
});

export const EscalatePatientSchema = z.object({
  body: z.object({
    urgency: z.enum(['routine', 'urgent', 'stat']).default('urgent'),
    sbar: z.object({
      situation: z.string().min(1, 'Situation is required'),
      background: z.string().optional(),
      assessment: z.string().min(1, 'Assessment is required'),
      recommendation: z.string().min(1, 'Recommendation is required'),
    }),
    toRoleCode: z.enum(['duty_doctor', 'consultant', 'mod']).default('duty_doctor'),
  }),
});

export const EscalationResponseSchema = z.object({
  body: z.object({
    /** Doctor who responded (default: the person the escalation is currently addressed to) */
    respondedBy: z.string().uuid().optional(),
    response: z.string().min(3, 'Record what the doctor advised').max(1000),
    actionTaken: z.string().max(1000).optional(),
    respondedAt: z.string().datetime().optional(),
  }),
});

export type AcknowledgeAlertInput = z.infer<typeof AcknowledgeAlertSchema>['body'];
export type EscalatePatientInput = z.infer<typeof EscalatePatientSchema>['body'];
export type EscalationResponseInput = z.infer<typeof EscalationResponseSchema>['body'];
