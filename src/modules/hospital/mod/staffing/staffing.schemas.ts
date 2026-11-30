import { z } from 'zod';

export const onDutyQuerySchema = z.object({
  areaType: z.string().optional(),
  departmentId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
});

export type OnDutyQuery = z.infer<typeof onDutyQuerySchema>;

export const recordAbsenceSchema = z.object({
  dutyRosterId: z.string().uuid(),
  reason: z.string().min(3, 'Reason must be at least 3 characters long').max(500),
  callerName: z.string().max(120).optional(),
  callerPhone: z.string().max(30).optional(),
});

export type RecordAbsenceInput = z.infer<typeof recordAbsenceSchema>;

export const callInReplacementSchema = z
  .object({
    dutyRosterId: z.string().uuid().optional(),
    originalShiftId: z.string().uuid().optional(),
    replacementEmployeeId: z.string().uuid(),
    reason: z.string().max(500).optional(),
    note: z.string().max(500).optional(),
    override: z.boolean().default(false).optional(),
    override_reason: z.string().max(500).optional(),
    overrideReason: z.string().max(500).optional(),
  })
  .refine((data) => data.dutyRosterId || data.originalShiftId, {
    message: 'dutyRosterId or originalShiftId is required',
  });

export type CallInReplacementInput = z.infer<typeof callInReplacementSchema>;

export const temporaryMoveSchema = z.object({
  dutyRosterId: z.string().uuid(),
  targetWardId: z.string().uuid(),
  reason: z.string().min(3, 'Reason must be at least 3 characters long').max(500),
  moveUntil: z.string().datetime().optional(),
});

export type TemporaryMoveInput = z.infer<typeof temporaryMoveSchema>;
