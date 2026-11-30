import { z } from 'zod';

export const startShiftSchema = z.object({
  handoverAckComment: z.string().optional(),
});

export const appointActingModSchema = z.object({
  modUserId: z.string().uuid(),
  reason: z.string().min(5, 'Reason must be at least 5 characters'),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  shiftName: z.string().default('Acting MOD Shift'),
  branchId: z.string().uuid().optional(),
});

export const openRestrictedPatientSchema = z.object({
  reason: z.string().min(5, 'A valid operational reason (minimum 5 characters) is required'),
});

export const listShiftsQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  status: z.enum(['open', 'handed_over', 'acknowledged', 'closed', 'all']).optional(),
  modUserId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
