import { z } from 'zod';
import { HospitalDefaultsSchema } from '../../config/hospitalDefaults';

const phoneRegex = /^[6-9]\d{9}$/;
const pincodeRegex = /^\d{6}$/;
const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const subdomainRegex = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

export const CreateHospitalSchema = z.object({
  // Basic
  name: z.string().min(3).max(150).optional(),
  hospitalName: z.string().min(3).max(150).optional(),
  legalName: z.string().min(1).max(200),
  hospitalType: z.enum(['clinic', 'single_speciality', 'multi_speciality', 'diagnostic_centre']),
  registrationNo: z.string().max(60).optional(),
  gstin: z.string().regex(gstinRegex, 'Invalid GSTIN format').optional().or(z.literal('')),
  pan: z.string().regex(panRegex, 'Invalid PAN format').optional().or(z.literal('')),
  // Contact
  email: z.string().email(),
  phone: z.string().regex(phoneRegex, '10-digit mobile number required'),
  addressLine1: z.string().min(1).max(200),
  addressLine2: z.string().max(200).optional(),
  city: z.string().min(1).max(80),
  district: z.string().max(80).optional(),
  state: z.string().min(1).max(80),
  pincode: z.string().regex(pincodeRegex, '6-digit pincode required'),
  // Access
  subdomain: z.string().regex(subdomainRegex, 'Lowercase letters, digits, hyphens only').max(63),
  // Plan
  planId: z.string().uuid(),
  billingCycle: z.enum(['monthly', 'yearly']),
  startAsTrial: z.boolean().default(false),
  trialDays: z.number().int().min(0).optional(),
  subscriptionStartDate: z.string().optional(),
  // Modules: optional; defaults to the plan's (section 5a — the type only suggests). Validated in the service.
  enabledModules: z.array(z.string()).min(1).optional(),
  // Config overrides on top of hospital_defaults; the merged result is validated with HospitalConfigSchema
  config: z.record(z.string(), z.unknown()).optional(),
  // Overrides on top of the plan's limits
  limits: z.object({
    maxUsers: z.number().int().min(1).optional(),
    maxBeds: z.number().int().min(0).optional(),
    maxBranches: z.number().int().min(1).optional(),
    storageGb: z.number().int().min(1).optional(),
    smsCredits: z.number().int().min(0).optional(),
    roleUserCaps: z.record(z.string(), z.number().int().min(0)).optional(),
    accessFeatures: z.array(z.string()).optional(),
    unlimitedUsers: z.boolean().optional(),
  }).optional(),
  // First admin
  adminName: z.string().min(1).max(120),
  adminEmail: z.string().email(),
  adminMobile: z.string().regex(phoneRegex, '10-digit mobile required'),
}).refine((d) => !!d.name || !!d.hospitalName, {
  message: 'Hospital name is required',
  path: ['name'],
}).refine((d) => d.startAsTrial || !!d.subscriptionStartDate, {
  message: 'Subscription start date is required when not starting as a trial',
  path: ['subscriptionStartDate'],
}).refine((d) => !d.subscriptionStartDate || !Number.isNaN(Date.parse(d.subscriptionStartDate)), {
  message: 'Invalid date',
  path: ['subscriptionStartDate'],
}).transform((d) => ({
  ...d,
  name: (d.name || d.hospitalName) as string,
}));

export const UpdateHospitalSchema = z.object({
  name: z.string().min(3).max(150).optional(),
  hospitalName: z.string().min(3).max(150).optional(),
  legalName: z.string().min(1).max(200).optional(),
  hospitalType: z.enum(['clinic', 'single_speciality', 'multi_speciality', 'diagnostic_centre']).optional(),
  registrationNo: z.string().max(60).optional(),
  gstin: z.string().regex(gstinRegex, 'Invalid GSTIN').optional().or(z.literal('')),
  pan: z.string().regex(panRegex, 'Invalid PAN').optional().or(z.literal('')),
  email: z.string().email().optional(),
  phone: z.string().regex(phoneRegex).optional(),
  addressLine1: z.string().min(1).max(200).optional(),
  addressLine2: z.string().max(200).optional(),
  city: z.string().min(1).max(80).optional(),
  district: z.string().max(80).optional(),
  state: z.string().min(1).max(80).optional(),
  pincode: z.string().regex(pincodeRegex).optional(),
}).transform((d) => ({
  ...d,
  name: d.name || d.hospitalName,
}));

export const ChangePlanSchema = z.object({
  planId: z.string().uuid(),
  billingCycle: z.enum(['monthly', 'yearly']),
  overrides: z.object({
    maxUsers: z.number().int().min(1).optional(),
    maxBeds: z.number().int().min(0).optional(),
    maxBranches: z.number().int().min(1).optional(),
    storageGb: z.number().int().min(1).optional(),
    smsCredits: z.number().int().min(0).optional(),
    roleUserCaps: z.record(z.string(), z.number().int().min(0)).optional(),
    accessFeatures: z.array(z.string()).optional(),
    unlimitedUsers: z.boolean().optional(),
  }).optional(),
});

// Either a list of module keys, or resetToPlan to copy the plan's modules back ("Reset to plan")
export const UpdateModulesSchema = z.object({
  enabledModules: z.array(z.string()).min(1).optional(),
  resetToPlan: z.boolean().optional(),
  autoRepair: z.boolean().optional().default(false),
}).refine((d) => d.resetToPlan || !!d.enabledModules, { message: 'enabledModules or resetToPlan is required', path: ['enabledModules'] });

const hospitalConfigBaseFields = {
  emergencyEnabled: z.boolean(),
  shiftHandoverMandatory: z.boolean(),
  doctorChartCoSign: z.boolean(),
  vitalsFrequencyDefaultHours: z.number().int().min(0).max(24),
  triageRequired: z.boolean(),
  bedReleaseRequiresClearance: z.boolean(),
  criticalAlertSms: z.boolean(),
  defaultTariff: z.enum(['cash', 'corporate', 'insurance', 'aarogyasri']),
};

// hospitals.config (section 5b): the hospital_defaults sections (section 8) plus the
// hospital-type flags kept from the earlier model (optional, so old configs stay valid)
export const HospitalConfigSchema = z.object({
  ...HospitalDefaultsSchema.shape,
  ...Object.fromEntries(Object.entries(hospitalConfigBaseFields).map(([k, v]) => [k, v.optional()])) as {
    [K in keyof typeof hospitalConfigBaseFields]: z.ZodOptional<(typeof hospitalConfigBaseFields)[K]>
  },
  accounts: z.record(z.string(), z.unknown()).optional(),
}).passthrough();

// PUT/PATCH body: any subset (deep); the service merges it into the current config and validates the result
export const UpdateHospitalConfigSchema = z.record(z.string(), z.unknown());

// GET /hospitals/type-defaults?hospitalType=clinic
export const TypeDefaultsQuerySchema = z.object({
  hospitalType: z.enum(['clinic', 'single_speciality', 'multi_speciality', 'diagnostic_centre']),
});

export const AdminStatusSchema = z.object({
  status: z.enum(['active', 'inactive']),
});

export const ChangeStatusSchema = z.object({
  status: z.enum(['active', 'suspended', 'terminated', 'reactivated']),
  reason: z.string().min(1).optional(),
  confirmCode: z.string().optional(),
}).refine((d) => {
  if (d.status === 'suspended' || d.status === 'terminated') return !!d.reason;
  return true;
}, { message: 'Reason is required for suspend/terminate', path: ['reason'] })
  .refine((d) => {
    if (d.status === 'terminated') return !!d.confirmCode;
    return true;
  }, { message: 'Hospital code confirmation required for termination', path: ['confirmCode'] });

export const AddAdminSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email(),
  mobile: z.string().regex(phoneRegex, '10-digit mobile required'),
});

export const HospitalFilterSchema = z.object({
  search: z.string().optional(),
  status: z.string().optional(),
  planId: z.string().uuid().optional(),
  state: z.string().optional(),
  city: z.string().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.string().optional().default('createdAt'),
  order: z.enum(['asc', 'desc']).optional().default('desc'),
});

export const CheckEntitlementSchema = z.object({
  action: z.enum(['create_user', 'assign_module', 'enable_feature', 'grant_user_access']),
  role: z.string().optional(),
  module: z.string().optional(),
  feature: z.string().optional(),
  // grant_user_access: the extra permissions for one user, { moduleKey: [actions] }
  userId: z.string().optional(),
  permissions: z.record(z.string(), z.array(z.string())).optional(),
  councilRegistrationNumber: z.string().optional(),
}).refine((d) => d.action !== 'assign_module' || !!d.module, { message: 'module is required', path: ['module'] })
  .refine((d) => d.action !== 'enable_feature' || !!d.feature, { message: 'feature is required', path: ['feature'] })
  .refine((d) => d.action !== 'grant_user_access' || !!d.permissions, { message: 'permissions are required', path: ['permissions'] });

export type HospitalConfigInput = z.infer<typeof HospitalConfigSchema>;
export type HospitalConfigValue = HospitalConfigInput;
export type UpdateHospitalConfigInput = z.infer<typeof UpdateHospitalConfigSchema>;
export type CreateHospitalInput = z.infer<typeof CreateHospitalSchema>;
export type UpdateHospitalInput = z.infer<typeof UpdateHospitalSchema>;
export type ChangePlanInput = z.infer<typeof ChangePlanSchema>;
export type UpdateModulesInput = z.infer<typeof UpdateModulesSchema>;
export type ChangeStatusInput = z.infer<typeof ChangeStatusSchema>;
export type AddAdminInput = z.infer<typeof AddAdminSchema>;
export type AdminStatusInput = z.infer<typeof AdminStatusSchema>;
export type HospitalFilterInput = z.infer<typeof HospitalFilterSchema>;
export type CheckEntitlementInput = z.infer<typeof CheckEntitlementSchema>;
