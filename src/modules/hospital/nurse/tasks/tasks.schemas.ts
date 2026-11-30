import { z } from 'zod';

export const CreateNursingTaskSchema = z.object({
  body: z.object({
    encounterId: z.string().uuid(),
    title: z.string().min(3, 'Task title is required'),
    priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
    dueAt: z.string().datetime().optional(),
    assignedUserId: z.string().uuid().optional(),
    details: z.record(z.string(), z.any()).optional(),
    serviceOrderId: z.string().uuid().optional(),
    carePlanNoteId: z.string().uuid().optional(),
  }),
});

export const CollectSampleSchema = z.object({
  body: z.object({
    specimenBarcode: z.string().trim().min(1, 'Specimen barcode is required'),
    identityMethod: z.enum(['scan', 'manual'], { message: 'Patient identity must be confirmed (scan or manual)' }),
    scannedWristbandValue: z.string().optional(),
    sentToLab: z.boolean().default(true),
    notes: z.string().optional(),
  }),
});

export const CollectSampleByOrderSchema = z.object({
  body: z.object({
    specimenBarcode: z.string().trim().min(1, 'Specimen barcode is required'),
    identityMethod: z.enum(['scan', 'manual'], { message: 'Patient identity must be confirmed (scan or manual)' }),
    scannedWristbandValue: z.string().optional(),
    scannedValue: z.string().optional(),
    sentToLab: z.boolean().default(false),
  }),
});

export const DelegateTaskSchema = z.object({
  body: z.object({
    targetNurseUserId: z.string().uuid('Target nurse user ID is required'),
    reason: z.string().min(3, 'Delegation reason is required'),
  }),
});

export const MarkTaskNotDoneSchema = z.object({
  body: z.object({
    notDoneReason: z.string().min(5, 'A valid reason of at least 5 characters is required'),
  }),
});

export const CarryOverTaskSchema = z.object({
  body: z.object({
    reason: z.string().min(3, 'Carry-over reason is required'),
    newDueAt: z.string().datetime().optional(),
  }),
});

export const CreateCarePlanSchema = z.object({
  body: z.object({
    diagnosis: z.string().min(1, 'Nursing diagnosis / focus is required'),
    problems: z.array(
      z.object({
        problem: z.string().min(1),
        goals: z.array(
          z.object({
            goal: z.string().min(1),
            targetDate: z.string().optional(),
          }),
        ),
        // A plain intervention is one task; one with frequencyHours recurs (until optional)
        interventions: z.array(
          z.union([
            z.string().min(1),
            z.object({
              text: z.string().min(1),
              frequencyHours: z.number().positive().max(168).optional(),
              until: z.string().datetime().optional(),
            }),
          ]),
        ),
      }),
    ).min(1, 'At least one problem with goals and interventions is required'),
    reviewDate: z.string().datetime().optional(),
  }),
});

export const EvaluateCarePlanSchema = z.object({
  body: z.object({
    carePlanNoteId: z.string().uuid('Care plan note ID is required'),
    evaluations: z.array(
      z.object({
        goal: z.string().min(1),
        status: z.enum(['met', 'partially_met', 'unmet']),
        note: z.string().min(3),
      }),
    ).min(1),
    overallOutcome: z.string().min(5, 'Overall care plan evaluation summary is required'),
    revisedInterventions: z.array(z.string()).optional(),
  }),
});

export type CreateNursingTaskInput = z.infer<typeof CreateNursingTaskSchema>['body'];
export type CollectSampleInput = z.infer<typeof CollectSampleSchema>['body'];
export type CollectSampleByOrderInput = z.infer<typeof CollectSampleByOrderSchema>['body'];
export type DelegateTaskInput = z.infer<typeof DelegateTaskSchema>['body'];
export type MarkTaskNotDoneInput = z.infer<typeof MarkTaskNotDoneSchema>['body'];
export type CarryOverTaskInput = z.infer<typeof CarryOverTaskSchema>['body'];
export type CreateCarePlanInput = z.infer<typeof CreateCarePlanSchema>['body'];
export type EvaluateCarePlanInput = z.infer<typeof EvaluateCarePlanSchema>['body'];
