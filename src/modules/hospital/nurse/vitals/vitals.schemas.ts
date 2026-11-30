import { z } from 'zod';

export const RecordVitalsSchema = z.object({
  body: z.object({
    recordedAt: z.string().datetime().optional(),
    downtimeEntry: z.boolean().optional(),
    note: z.string().max(200).optional(),
    // Vitals with physiological ranges
    temp: z.number().min(30, 'Temperature too low (< 30°C)').max(45, 'Temperature too high (> 45°C)').optional(),
    pulse: z.number().int().min(20, 'Pulse too low (< 20 bpm)').max(250, 'Pulse too high (> 250 bpm)').optional(),
    bpSys: z.number().int().min(40, 'Systolic BP too low (< 40 mmHg)').max(300, 'Systolic BP too high (> 300 mmHg)').optional(),
    bpDia: z.number().int().min(20, 'Diastolic BP too low (< 20 mmHg)').max(200, 'Diastolic BP too high (> 200 mmHg)').optional(),
    rr: z.number().int().min(4, 'Respiration rate too low (< 4/min)').max(60, 'Respiration rate too high (> 60/min)').optional(),
    spo2: z.number().int().min(50, 'SpO2 too low (< 50%)').max(100, 'SpO2 cannot exceed 100%').optional(),
    o2Support: z.boolean().optional(),
    o2Flow: z.number().min(0).max(60).optional(),
    avpu: z.enum(['A', 'V', 'P', 'U']).optional(),
    gcs: z.number().int().min(3).max(15).optional(),
    pain: z.number().int().min(0).max(10).optional(),
    sugar: z.number().min(10).max(800).optional(),
    height: z.number().min(20).max(250).optional(),
    weight: z.number().min(0.5).max(400).optional(),
    // Optional PEWS components for pediatrics
    pewsBehavior: z.number().int().min(0).max(3).optional(),
    pewsCardiovascular: z.number().int().min(0).max(3).optional(),
    pewsRespiratory: z.number().int().min(0).max(3).optional(),
  }),
});

export const CorrectVitalSchema = z.object({
  body: z.object({
    correctedValueNum: z.number().nullable().optional(),
    correctedValueText: z.string().nullable().optional(),
    reason: z.string().min(5, 'Correction reason must be at least 5 characters'),
  }),
});

export type RecordVitalsInput = z.infer<typeof RecordVitalsSchema>['body'];
export type CorrectVitalInput = z.infer<typeof CorrectVitalSchema>['body'];
