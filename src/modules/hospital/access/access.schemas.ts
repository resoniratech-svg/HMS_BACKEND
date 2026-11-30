import { z } from 'zod';

export const PERMISSION_ACTIONS = ['view', 'create', 'edit', 'approve', 'delete', 'export', 'print'] as const;

export const PermissionsMapSchema = z.record(
  z.string(),
  z.array(z.enum(PERMISSION_ACTIONS)),
);

export const CreateCustomRoleSchema = z.object({
  name: z.string().trim().min(2).max(120),
  basedOnRole: z.string().trim().min(2).max(50),
  description: z.string().trim().min(2),
  permissions: PermissionsMapSchema.optional(),
});

export const UpdateRoleSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().optional(),
});

export const UpdateRolePermissionsSchema = z.object({
  permissions: PermissionsMapSchema,
});
