import { z } from 'zod';

export const validateCouponSchema = z.object({
  code: z.string().trim().min(1, 'Coupon code is required'),
  patientId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  billAmount: z.number().min(0, 'Bill amount must be positive'),
  serviceType: z.string().optional(),
});

export type ValidateCouponInput = z.infer<typeof validateCouponSchema>;
