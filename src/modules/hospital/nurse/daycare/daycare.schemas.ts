import { z } from 'zod';

export const DialysisSessionSchema = z.object({
  body: z.object({
    accessType: z.enum(['av_fistula', 'av_graft', 'permcath', 'temporary_catheter']),
    accessSite: z.string().min(2, 'Access site description is required'),
    // fistula / graft only: never assumed present when not checked
    accessBruitThrillPresent: z.boolean().optional(),
    preDialysisWeightKg: z.number().positive('Pre-dialysis weight is required'),
    dryWeightKg: z.number().positive('Prescribed dry weight is required'),
    targetUltrafiltrationMl: z.number().positive('Target UF volume is required'),
    heparinPrimingUnits: z.number().min(0).optional(),
    heparinInfusionRatePerHour: z.number().min(0).optional(),
    bloodFlowRateQb: z.number().min(50).max(600, 'Blood flow rate Qb in ml/min'),
    dialysateFlowRateQd: z.number().min(300).max(1000).optional(),
    transmembranePressureTmp: z.number().optional(),
    preDialysisBpSys: z.number(),
    preDialysisBpDia: z.number(),
    postDialysisBpSys: z.number().optional(),
    postDialysisBpDia: z.number().optional(),
    postDialysisWeightKg: z.number().positive().optional(),
    actualFluidRemovedMl: z.number().min(0).optional(),
    complications: z.enum(['none', 'hypotension', 'cramps', 'bleeding', 'chest_pain', 'fever', 'other']).optional(),
    status: z.enum(['in_progress', 'completed']),
    notes: z.string().optional(),
    downtimeEntry: z.boolean().optional(),
  }),
});

const SessionVitals = {
  pulse: z.number().min(0).max(300).optional(),
  bpSys: z.number().min(0).max(300).optional(),
  bpDia: z.number().min(0).max(250).optional(),
  spo2: z.number().min(0).max(100).optional(),
  temp: z.number().min(30).max(45).optional(),
  rr: z.number().min(0).max(80).optional(),
};

export const DaycareCheckInSchema = z.object({
  body: z.object({
    weightKg: z.number().positive().max(400).optional(),
    ...SessionVitals,
    accessChecked: z.boolean().optional(),
    consentVerified: z.boolean().optional(),
    notes: z.string().optional(),
  }),
});

export const IntraSessionVitalsSchema = z.object({
  body: z
    .object({
      ...SessionVitals,
      bloodFlowRateQb: z.number().min(0).max(600).optional(),
      venousPressure: z.number().min(-100).max(500).optional(),
      transmembranePressureTmp: z.number().min(-100).max(600).optional(),
      ufRemovedMl: z.number().min(0).optional(),
      notes: z.string().optional(),
      downtimeEntry: z.boolean().optional(),
    })
    .refine((b) => Object.keys(b).some((k) => !['notes', 'downtimeEntry'].includes(k)), { message: 'At least one reading is required' }),
});

export const DaycareListQuerySchema = z.object({
  query: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD').optional() }),
});

export type DaycareCheckInInput = z.input<typeof DaycareCheckInSchema>['body'];
export type IntraSessionVitalsInput = z.input<typeof IntraSessionVitalsSchema>['body'];
export type DialysisSessionInput = z.input<typeof DialysisSessionSchema>['body'];
