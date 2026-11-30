import { z } from 'zod';

export const DischargeAdviceSchema = z.object({
  encounterId: z.string().uuid(),
  dischargeType: z.enum(['normal', 'lama', 'referral', 'transfer', 'death']),
  plannedDischargeAt: z.string().datetime().optional().nullable(),
  dischargeInstructions: z.string().optional().nullable(),
  followUpDate: z.string().optional().nullable(),
  followUpInstructions: z.string().optional().nullable(),
  transportMode: z
    .enum(['own_transport', 'wheelchair', 'hospital_ambulance', 'als_ambulance', 'dead_body_van'])
    .optional()
    .nullable(),

  // LAMA (Left Against Medical Advice) specific fields
  lamaReason: z.string().optional().nullable(),
  lamaRiskCounseling: z.string().optional().nullable(),
  lamaAttendantName: z.string().optional().nullable(),

  // Death / Expiry specific fields
  deathTime: z.string().datetime().optional().nullable(),
  immediateCause: z.string().optional().nullable(),
  antecedentCause: z.string().optional().nullable(),
  underlyingCause: z.string().optional().nullable(),
  resuscitationAttempted: z.boolean().optional(),
  resuscitationSummary: z.string().optional().nullable(),
});

export const CreateDischargeSummarySchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.followUpDate && copy.followUpPlan) {
      const match = String(copy.followUpPlan).match(/\d{4}-\d{2}-\d{2}/);
      copy.followUpDate = match ? match[0] : String(copy.followUpPlan);
    }
    return copy;
  }
  return val;
}, z.object({
  encounterId: z.string().uuid(),
  hospitalCourse: z.string().min(1),
  conditionAtDischarge: z.string().min(1),
  dischargeVitals: z
    .object({
      bp: z.string().optional(),
      pulse: z.number().optional(),
      temp: z.number().optional(),
      spo2: z.number().optional(),
    })
    .optional(),
  dietaryAdvice: z.string().optional().nullable(),
  activityAdvice: z.string().optional().nullable(),
  followUpDate: z.string().optional().nullable(),
  urgentWarningSigns: z.array(z.string()).optional(),
  clinicalNotes: z.string().optional().nullable(),
}).passthrough());

export type DischargeAdviceInput = z.input<typeof DischargeAdviceSchema>;
export type CreateDischargeSummaryInput = z.input<typeof CreateDischargeSummarySchema>;
