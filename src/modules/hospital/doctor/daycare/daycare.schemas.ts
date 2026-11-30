import { z } from 'zod';

export const CreateDaycarePlanSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (copy.preopChecklist && typeof copy.preopChecklist === 'object') {
      const p = copy.preopChecklist;
      copy.preopChecklist = {
        npoConfirmed: p.npoConfirmed ?? p.fasting_confirmed ?? true,
        consentObtained: p.consentObtained ?? p.consent_verified ?? true,
        bloodWorkNormal: p.bloodWorkNormal ?? true,
        accompanyingAdultConfirmed: p.accompanyingAdultConfirmed ?? p.companion_present ?? true,
      };
    }
    return copy;
  }
  return val;
}, z.object({
  encounterId: z.string().uuid(),
  plannedProcedure: z.string().min(1).max(200),
  procedureCode: z.string().max(40).optional().nullable(),
  scheduledDate: z.string(),
  estimatedDurationMinutes: z.number().int().positive().optional().default(60),
  preopChecklist: z
    .object({
      npoConfirmed: z.boolean().default(true),
      consentObtained: z.boolean().default(true),
      bloodWorkNormal: z.boolean().default(true),
      accompanyingAdultConfirmed: z.boolean().default(true),
    })
    .default({
      npoConfirmed: true,
      consentObtained: true,
      bloodWorkNormal: true,
      accompanyingAdultConfirmed: true,
    }),
  dischargeTargetHours: z.number().positive().optional().default(4),
  clinicalNotes: z.string().optional().nullable(),
}));

export const CreateProcedureNoteSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.anaesthesiaUsed && (copy.anaesthesiaType || copy.anaesthesia)) {
      copy.anaesthesiaUsed = copy.anaesthesiaType || copy.anaesthesia;
    }
    if (!copy.indication) {
      copy.indication = copy.procedureName || 'Elective day-care procedure';
    }
    if (!copy.technique) {
      copy.technique = copy.hemostasis || 'Standard aseptic day-care technique';
    }
    if (!copy.postProcedureInstructions) {
      copy.postProcedureInstructions = 'Routine post-procedure observation; discharge when PADSS >= 9';
    }
    return copy;
  }
  return val;
}, z.object({
  encounterId: z.string().uuid(),
  procedureName: z.string().min(1).max(200),
  procedureCode: z.string().max(40).optional().nullable(),
  indication: z.string().min(1),
  anaesthesiaUsed: z.string().min(1),
  technique: z.string().min(1),
  findings: z.string().optional().nullable(),
  specimens: z.array(z.string()).optional(),
  complications: z.string().optional().nullable(),
  postProcedureInstructions: z.string().min(1),
}));

export const DaycareDischargeAssessmentSchema = z.object({
  encounterId: z.string().uuid(),
  vitalSignsScore: z.number().int().min(0).max(2),
  activityScore: z.number().int().min(0).max(2),
  nauseaVomitingScore: z.number().int().min(0).max(2),
  painScore: z.number().int().min(0).max(2),
  surgicalBleedingScore: z.number().int().min(0).max(2),
  voided: z.boolean().default(true),
  toleratedOralFluids: z.boolean().default(true),
  escortPresent: z.boolean().default(true),
  clinicalSummary: z.string().optional().nullable(),
});

export type CreateDaycarePlanInput = z.input<typeof CreateDaycarePlanSchema>;
export type CreateProcedureNoteInput = z.input<typeof CreateProcedureNoteSchema>;
export type DaycareDischargeAssessmentInput = z.input<typeof DaycareDischargeAssessmentSchema>;
