import { z } from 'zod';

export const dischargeTrackerQuerySchema = z.object({
  status: z.enum(['all', 'pending', 'stuck']).default('all').optional(),
  stage: z.enum(['advised', 'pharmacy_clearance', 'billing_prepared', 'payment_received', 'vacated']).optional(),
  blocker: z.enum(['pharmacy', 'billing', 'insurance', 'transport', 'attendant', 'nursing']).optional(),
  departmentId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
});

export type DischargeTrackerQuery = z.infer<typeof dischargeTrackerQuerySchema>;

export const escalateBlockerSchema = z.object({
  blocker: z.enum(['pharmacy', 'billing', 'insurance', 'transport', 'attendant', 'nursing']),
  note: z.string().min(3, 'Note must be at least 3 characters').max(1000),
});

export type EscalateBlockerInput = z.infer<typeof escalateBlockerSchema>;

export const nudgeDischargeSchema = z.object({
  stage: z.enum(['pharmacy', 'billing', 'insurance', 'nursing', 'transport', 'attendant', 'ward']).optional(),
  note: z.string().min(2, 'Note must be at least 2 characters').max(1000),
});

export type NudgeDischargeInput = z.infer<typeof nudgeDischargeSchema>;

export const expediteDischargeSchema = z.object({
  reason: z.string().min(2, 'Reason must be at least 2 characters').max(1000),
});

export type ExpediteDischargeInput = z.infer<typeof expediteDischargeSchema>;

export const recordDischargeAbscondedSchema = z.object({
  policeStation: z.string().min(2, 'Police station is required').max(120),
  officerName: z.string().min(2, 'Officer name is required').max(120),
  intimationTime: z.string().optional(),
  reference: z.string().min(2, 'Reference / Diary number is required').max(120),
});

export type RecordDischargeAbscondedInput = z.infer<typeof recordDischargeAbscondedSchema>;

export const creditDischargeRequestSchema = z.object({
  amount: z.number().min(0, 'Amount must be non-negative'),
  reason: z.string().min(3, 'Reason must be at least 3 characters').max(1000),
  guarantorName: z.string().max(120).optional(),
  guarantorContact: z.string().max(30).optional(),
});

export type CreditDischargeRequestInput = z.infer<typeof creditDischargeRequestSchema>;
