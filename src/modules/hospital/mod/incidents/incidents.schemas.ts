import { z } from 'zod';

export const INCIDENT_TYPES = [
  'fire',
  'missing_patient',
  'bomb_threat',
  'security',
  'code_event',
  'fall',
  'medication_error',
  'equipment_failure',
  'sentinel_event',
  'transfusion_reaction',
  'contrast_reaction',
  'wrong_patient',
  'needle_stick',
  'pressure_sore',
  'violence',
  'it_downtime',
  'device_loss',
  'other',
] as const;

export const HARM_LEVELS = ['none', 'minor', 'moderate', 'severe', 'death'] as const;

export const listIncidentsQuerySchema = z.object({
  status: z.enum(['reported', 'under_review', 'resolved', 'closed', 'all']).default('all').optional(),
  incidentType: z.enum(INCIDENT_TYPES).optional(),
  harmLevel: z.enum(HARM_LEVELS).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().min(1).default(1).optional(),
  limit: z.coerce.number().min(1).max(100).default(20).optional(),
});

export type ListIncidentsQuery = z.infer<typeof listIncidentsQuerySchema>;

export const reportIncidentSchema = z.object({
  incidentType: z.enum(INCIDENT_TYPES),
  harmLevel: z.enum(HARM_LEVELS).default('none'),
  description: z.string().min(5, 'Description must be at least 5 characters'),
  occurredAt: z.string().datetime().optional(),
  locationId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  patientId: z.string().uuid().optional(),
  encounterId: z.string().uuid().optional(),
  immediateAction: z.string().max(1000).optional(),
  informed: z.array(z.string()).default([]).optional(),
});

export type ReportIncidentInput = z.infer<typeof reportIncidentSchema>;

export const escalateIncidentSchema = z.object({
  escalateTo: z.enum(['admin', 'quality']),
  reason: z.string().min(3, 'Reason must be at least 3 characters long').max(1000),
});

export type EscalateIncidentInput = z.infer<typeof escalateIncidentSchema>;

export const closeIncidentSchema = z.object({
  reviewNotes: z.string().min(3, 'Review notes required').max(2000),
  preventiveAction: z.string().max(1000).optional(),
  status: z.enum(['under_review', 'resolved', 'closed']).default('closed'),
});

export type CloseIncidentInput = z.infer<typeof closeIncidentSchema>;
