import { z } from 'zod';

export const CreateHandoverSchema = z.object({
  body: z.object({
    toUserId: z.string().uuid().optional(),
    wardIds: z.array(z.string().uuid()).default([]),
    shiftName: z.string().min(1, 'Shift name is required'),
    shiftDate: z.string().optional(),
    content: z.object({
      patients: z.array(
        z.object({
          patientId: z.string().uuid(),
          encounterId: z.string().uuid().optional(),
          patientName: z.string().optional(),
          patientNo: z.string().optional(),
          bedName: z.string().optional(),
          situation: z.string().min(1),
          background: z.string().optional(),
          assessment: z.string().min(1),
          recommendation: z.string().min(1),
          familyConcerns: z.string().max(2000).optional(),
          pendingTasksCount: z.number().optional(),
          dosesDueCount: z.number().optional(),
        }),
      ).min(1, 'At least one patient SBAR entry is required'),
    }),
  }),
});

export const AcknowledgeHandoverSchema = z.object({
  body: z.object({
    patientIds: z.array(z.string().uuid()).optional(), // specific patients, or all if omitted
    remarks: z.string().optional(),
  }),
});

export const CloseShiftSchema = z.object({
  body: z.object({
    wardId: z.string().uuid(),
    chargeOverrideToken: z.string().optional(), // required if there are unacknowledged critical alerts
    overrideReason: z.string().optional(), // required with the override token
  }),
});

export type CreateHandoverInput = z.infer<typeof CreateHandoverSchema>['body'];
export type AcknowledgeHandoverInput = z.infer<typeof AcknowledgeHandoverSchema>['body'];
export type CloseShiftInput = z.infer<typeof CloseShiftSchema>['body'];
