import { z } from 'zod';

export const NurseAuthConfirmSchema = z.object({
  body: z.object({
    loginId: z.string().min(1, 'Login ID, email, or employee ID is required').optional(),
    email: z.string().email().optional(),
    userId: z.string().uuid().optional(),
    password: z.string().min(1, 'Password or PIN is required'),
    purpose: z.enum(['double_check', 'witness', 'general']).default('double_check'),
  }).refine((data) => data.loginId || data.email || data.userId, {
    message: 'Either loginId, email, or userId must be provided for the second nurse',
  }),
});

export type NurseAuthConfirmInput = z.infer<typeof NurseAuthConfirmSchema>['body'];
