import { z } from 'zod';

export const CreateIncidentSchema = z.object({
  body: z.object({
    incidentType: z.enum([
      'fall',
      'medication_error',
      'wrong_patient',
      'needle_stick',
      'pressure_sore',
      'transfusion_reaction',
      'equipment_failure',
      'violence',
      'complaint',
      'other',
    ]),
    patientId: z.string().uuid().optional(),
    encounterId: z.string().uuid().optional(),
    branchId: z.string().uuid().optional(),
    locationId: z.string().uuid().optional(),
    occurredAt: z.string().datetime().optional(),
    description: z.string().min(10, 'A detailed description of the incident is required'),
    harmLevel: z.enum(['none', 'minor', 'moderate', 'severe', 'death']),
    immediateAction: z.string().optional(),
    informed: z
      .array(
        z.object({
          role: z.string(),
          userId: z.string().uuid().optional(),
          at: z.string().optional(),
        }),
      )
      .optional(),
  }),
});

export const ReviewIncidentSchema = z.object({
  body: z.object({
    status: z.enum(['under_review', 'closed']),
    findings: z.string().min(5, 'Review findings are required'),
    actionsTaken: z.string().min(5, 'Action taken is required'),
    preventiveMeasures: z.string().optional(),
  }),
});

export type CreateIncidentInput = z.input<typeof CreateIncidentSchema>['body'];
export type ReviewIncidentInput = z.input<typeof ReviewIncidentSchema>['body'];
