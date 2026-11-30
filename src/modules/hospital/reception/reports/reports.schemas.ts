import { z } from 'zod';

export const dateRangeQuerySchema = z.object({
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  counterId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  doctorId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  format: z.enum(['json', 'excel']).default('json').optional(),
});
