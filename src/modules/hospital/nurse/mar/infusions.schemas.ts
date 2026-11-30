import { z } from 'zod';

// Infusion events (Module 7): start / rate change (titration) / bag change / stop; pause, resume and bolus kept
export const InfusionEventSchema = z.object({
  body: z.object({
    event: z.enum(['start', 'rate_change', 'bag_change', 'bolus', 'pause', 'resume', 'stop']),
    fluidName: z.string().min(1, 'Fluid name is required'),
    additive: z.string().optional(),
    rate: z.number().min(0, 'Rate must be non-negative'),
    rateUnit: z.enum(['ml/hr', 'drops/min', 'mcg/kg/min', 'mg/hr', 'units/hr']),
    doseRate: z.number().optional(),
    doseRateUnit: z.string().optional(),
    volumeInfused: z.number().min(0).optional(),
    totalVolume: z.number().positive().optional(),
    route: z.string().optional(),
    site: z.string().min(1, 'Infusion site is required'),
    reason: z.string().max(200).optional(),
    batchNo: z.string().max(40).optional(),
    // The doctor's infusion order; required (from the path) on /encounters/:id/infusions/:orderId/event
    medicationOrderId: z.string().uuid().optional(),
    pumpAlarm: z.string().max(100).optional(),
    confirmationToken: z.string().optional(), // high-alert drug (from hospital settings) at start / rate change
    witnessToken: z.string().optional(), // controlled drug at start / bag change
    identityMethod: z.enum(['scan', 'manual']).optional(), // required at start
    scannedValue: z.string().optional(),
    identityConfirmed: z.boolean().optional(),
    downtimeEntry: z.boolean().optional(),
    recordIntake: z.boolean().optional(), // auto-record in observations intake if volumeInfused > 0
  }),
});

export type InfusionEventInput = z.infer<typeof InfusionEventSchema>['body'];
