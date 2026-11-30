import { z } from 'zod';

export const CreateAssignmentSchema = z.object({
  body: z.object({
    wardId: z.string().uuid('Valid ward ID is required'),
    nurseUserId: z.string().uuid('Valid nurse user ID is required'),
    bedIds: z.array(z.string().uuid()).min(1, 'At least one bed ID is required'),
    shiftDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'shiftDate must be YYYY-MM-DD'),
    shiftName: z.string().min(1, 'shiftName is required'),
    validFrom: z.string().datetime(),
    validTo: z.string().datetime(),
    assignmentType: z.enum(['primary', 'break_cover', 'reassignment']).default('primary'),
  }),
});

export const UpdateAssignmentSchema = z.object({
  body: z.object({
    bedIds: z.array(z.string().uuid()).optional(),
    validTo: z.string().datetime().optional(),
    status: z.enum(['active', 'ended', 'cancelled']).optional(),
  }),
});

export const BreakCoverSchema = z.object({
  body: z.object({
    wardId: z.string().uuid('Valid ward ID is required'),
    originalNurseUserId: z.string().uuid('Original nurse ID is required'),
    coverNurseUserId: z.string().uuid('Cover nurse ID is required'),
    bedIds: z.array(z.string().uuid()).min(1, 'At least one bed ID is required'),
    validFrom: z.string().datetime(),
    validTo: z.string().datetime(),
    reason: z.string().optional(),
  }),
});

export const MarkAbsentSchema = z.object({
  body: z.object({
    nurseUserId: z.string().uuid('Valid nurse user ID is required'),
    wardId: z.string().uuid('Valid ward ID is required'),
    shiftDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'shiftDate must be YYYY-MM-DD'),
    shiftName: z.string().min(1, 'shiftName is required'),
    reason: z.string().min(3, 'Reason of at least 3 characters is required'),
  }),
});

export type CreateAssignmentInput = z.infer<typeof CreateAssignmentSchema>['body'];
export type UpdateAssignmentInput = z.infer<typeof UpdateAssignmentSchema>['body'];
export type BreakCoverInput = z.infer<typeof BreakCoverSchema>['body'];
export type MarkAbsentInput = z.infer<typeof MarkAbsentSchema>['body'];
