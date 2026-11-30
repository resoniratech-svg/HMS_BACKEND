import { z } from 'zod';

export const EMERGENCY_CODE_TYPES = [
  'blue', // Medical Emergency / Cardiac Arrest
  'red', // Fire
  'pink', // Infant / Child Abduction
  'black', // Bomb Threat
  'yellow', // Chemical Spill / Internal Disaster
  'orange', // Mass Casualty / External Disaster
  'grey', // Combative Person / Security Emergency
] as const;

export const EMERGENCY_CODE_STATUS = ['active', 'deactivated', 'all'] as const;

export const listCodesQuerySchema = z.object({
  status: z.enum(EMERGENCY_CODE_STATUS).default('all').optional(),
  codeType: z.enum(EMERGENCY_CODE_TYPES).optional(),
  page: z.coerce.number().min(1).default(1).optional(),
  limit: z.coerce.number().min(1).max(100).default(20).optional(),
});

export type ListCodesQuery = z.infer<typeof listCodesQuerySchema>;

export const activateCodeSchema = z.object({
  codeType: z.enum(EMERGENCY_CODE_TYPES),
  locationId: z.string().uuid().optional(),
  areaName: z.string().min(2, 'Area/Location name is required').max(150),
  details: z.string().min(3, 'Activation details required').max(1000),
  patientId: z.string().uuid().optional(),
  encounterId: z.string().uuid().optional(),
  priority: z.enum(['high', 'urgent', 'stat']).default('stat'),
});

export type ActivateCodeInput = z.infer<typeof activateCodeSchema>;

export const recordResponderSchema = z.object({
  name: z.string().min(2, 'Responder name required').max(150),
  role: z.string().min(2, 'Responder role required').max(100),
  arrivedAt: z.string().datetime().optional(),
  notes: z.string().max(500).optional(),
});

export type RecordResponderInput = z.infer<typeof recordResponderSchema>;

export const deactivateCodeSchema = z.object({
  outcome: z.enum(['resolved', 'false_alarm', 'standdown']),
  summary: z.string().min(3, 'Summary of deactivation/all-clear required').max(2000),
  allClearAnnounced: z.boolean().default(true),
});

export type DeactivateCodeInput = z.infer<typeof deactivateCodeSchema>;

// Mass Casualty Mode
export const declareMassCasualtySchema = z.object({
  declaredBy: z.string().min(2, 'Authority/Official declaring mass casualty mode is required').max(150),
  reason: z.string().min(5, 'Reason for mass casualty declaration required').max(1000),
  expectedCasualties: z.number().int().min(1).default(10),
  surgeWards: z.array(z.string()).default([]),
  holdElectives: z.boolean().default(true),
  actionsTaken: z.array(z.string()).default([]),
});

export type DeclareMassCasualtyInput = z.infer<typeof declareMassCasualtySchema>;

export const deactivateMassCasualtySchema = z.object({
  reason: z.string().min(3, 'Reason for standing down mass casualty mode required').max(1000),
  summary: z.string().max(2000).optional(),
  casualtiesHandled: z.number().int().min(0).optional(),
});

export type DeactivateMassCasualtyInput = z.infer<typeof deactivateMassCasualtySchema>;
