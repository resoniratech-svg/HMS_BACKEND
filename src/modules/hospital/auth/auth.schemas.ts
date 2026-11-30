import { z } from 'zod';

export const LoginSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      emailOrMobile: val.emailOrMobile ?? val.email ?? val.mobile ?? val.username,
    };
  }
  return val;
}, z.object({
  emailOrMobile: z.string().trim().min(3).max(160),
  password: z.string().min(1, 'Password is required'),
  rememberMe: z.boolean().default(false).optional(),
  channel: z.enum(['web', 'doctor_app']).default('web').optional(),
  hospitalSlug: z.string().optional(),
  username: z.string().optional(),
}));

export const ForgotPasswordSchema = z.object({
  emailOrMobile: z.string().trim().min(3).max(160),
}).strict();

export const ChangePasswordSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      currentPassword: val.currentPassword ?? val.oldPassword,
    };
  }
  return val;
}, z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
  confirmPassword: z.string().min(8).optional(),
  oldPassword: z.string().optional(),
}).strict().refine((d) => !d.confirmPassword || d.newPassword === d.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
}));

export const UpdateProfileSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  mobile: z.string().trim().regex(/^[0-9]{10}$/, 'Must be a 10-digit mobile number').optional(),
  profile: z.record(z.string(), z.unknown()).optional(),
}).strict();

export type LoginInput = z.infer<typeof LoginSchema>;
export type ForgotPasswordInput = z.infer<typeof ForgotPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>;
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;
