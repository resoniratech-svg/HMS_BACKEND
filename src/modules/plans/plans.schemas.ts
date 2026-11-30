import { z } from 'zod';
import { ALL_MODULE_KEYS, CORE_MODULE_KEYS, HOSPITAL_ROLES, ACCESS_FEATURES } from '../../config/constants';
import { validateModuleDependencies } from '../../utils/moduleDependencies';

export const PlanModulesSchema = z
  .array(z.string())
  .min(1, 'At least one module required')
  .refine((m) => m.every((k) => ALL_MODULE_KEYS.includes(k)), { message: 'Unknown module key (see GET /modules)' })
  .refine((m) => new Set(m).size === m.length, { message: 'Duplicate module' })
  .transform((modules) => {
    // Core modules (registration, opd, billing, reports) are always enabled and cannot be turned off (rule 3)
    const set = new Set(modules);
    for (const core of CORE_MODULE_KEYS) {
      set.add(core);
    }
    return Array.from(set);
  })
  .superRefine((modules, ctx) => {
    const res = validateModuleDependencies(modules);
    if (!res.valid) {
      for (const err of res.errors) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Module "${err.module}" requires: ${err.missing.join(', ')}`,
        });
      }
    }
  });

// No defaults here: on PATCH a missing field must stay missing (and keep the stored value)
const RoleUserCapsBase = z.record(
  z.string().refine((r) => (HOSPITAL_ROLES as readonly string[]).includes(r), 'Invalid hospital role code'),
  z.number().int().min(0, 'Role cap cannot be negative')
);
export const RoleUserCapsSchema = RoleUserCapsBase.default({});

const AccessFeaturesBase = z.array(z.enum(ACCESS_FEATURES)).transform((features) => {
  const set = new Set(features);
  set.add('web_portal');
  return Array.from(set);
});
export const AccessFeaturesSchema = z.array(z.enum(ACCESS_FEATURES)).default(['web_portal']).pipe(AccessFeaturesBase);

export const CreatePlanSchema = z.object({
  name: z.string().trim().min(1, 'Name required').max(80),
  code: z.string().trim().min(1).max(20).toUpperCase().regex(/^[A-Z0-9_-]+$/, 'Letters, digits, hyphen or underscore'),
  description: z.string().optional(),
  priceMonthly: z.number().min(0, 'Price cannot be negative'),
  priceYearly: z.number().min(0, 'Price cannot be negative'),
  trialDays: z.number().int().min(0).default(14),
  modules: PlanModulesSchema,
  maxUsers: z.number().int().min(1),
  maxBeds: z.number().int().min(0),
  maxBranches: z.number().int().min(1),
  storageGb: z.number().int().min(1),
  smsCredits: z.number().int().min(0).default(0),
  roleUserCaps: RoleUserCapsSchema.optional().default({}),
  accessFeatures: AccessFeaturesSchema.optional().default(['web_portal']),
  unlimitedUsers: z.boolean().default(false),
  status: z.enum(['active', 'inactive']).default('active'),
}).superRefine((data, ctx) => {
  // 1. live_tracking feature needs live_tracking module
  if (data.accessFeatures?.includes('live_tracking') && !data.modules.includes('live_tracking')) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'live_tracking access feature requires the live_tracking module to be enabled',
      path: ['accessFeatures'],
    });
  }

  // 2. role caps sum may not exceed maxUsers unless unlimitedUsers is true
  if (!data.unlimitedUsers && data.roleUserCaps) {
    const sum = Object.values(data.roleUserCaps).reduce((a, b) => a + b, 0);
    if (sum > data.maxUsers) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Sum of role user caps (${sum}) cannot exceed total max users (${data.maxUsers})`,
        path: ['roleUserCaps'],
      });
    }
  }
});

export const UpdatePlanSchema = z.object({
  name: z.string().trim().min(1, 'Name required').max(80).optional(),
  code: z.string().trim().min(1).max(20).toUpperCase().regex(/^[A-Z0-9_-]+$/, 'Letters, digits, hyphen or underscore').optional(),
  description: z.string().optional(),
  priceMonthly: z.number().min(0, 'Price cannot be negative').optional(),
  priceYearly: z.number().min(0, 'Price cannot be negative').optional(),
  trialDays: z.number().int().min(0).optional(),
  modules: PlanModulesSchema.optional(),
  maxUsers: z.number().int().min(1).optional(),
  maxBeds: z.number().int().min(0).optional(),
  maxBranches: z.number().int().min(1).optional(),
  storageGb: z.number().int().min(1).optional(),
  smsCredits: z.number().int().min(0).optional(),
  roleUserCaps: RoleUserCapsBase.optional(),
  accessFeatures: AccessFeaturesBase.optional(),
  unlimitedUsers: z.boolean().optional(),
  status: z.enum(['active', 'inactive']).optional(),
}).superRefine((data, ctx) => {
  if (data.accessFeatures && data.modules && data.accessFeatures.includes('live_tracking') && !data.modules.includes('live_tracking')) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'live_tracking access feature requires the live_tracking module to be enabled',
      path: ['accessFeatures'],
    });
  }

  if (data.unlimitedUsers === false && data.maxUsers !== undefined && data.roleUserCaps) {
    const sum = Object.values(data.roleUserCaps).reduce((a, b) => a + b, 0);
    if (sum > data.maxUsers) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Sum of role user caps (${sum}) cannot exceed total max users (${data.maxUsers})`,
        path: ['roleUserCaps'],
      });
    }
  }
});

export const PlanStatusSchema = z.object({
  status: z.enum(['active', 'inactive']),
});

export const PlanFilterSchema = z.object({
  search: z.string().optional(),
  status: z.enum(['active', 'inactive']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.string().optional().default('createdAt'),
  order: z.enum(['asc', 'desc']).optional().default('desc'),
});

export type CreatePlanInput = z.infer<typeof CreatePlanSchema>;
export type UpdatePlanInput = z.infer<typeof UpdatePlanSchema>;
export type PlanFilterInput = z.infer<typeof PlanFilterSchema>;
