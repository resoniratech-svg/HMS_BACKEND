import { z } from 'zod';

export const HOSPITAL_ROLES = [
  'hospital_admin',
  'receptionist',
  'doctor',
  'nurse',
  'lab_technician',
  'radiology',
  'pharmacist',
  'accounts',
  'hr',
  'it',
  'manager_on_duty',
  'marketing',
] as const;

export const ClinicalProfileSchema = z.object({
  qualifications: z.string().trim().optional(),
  council: z.string().trim().optional(),
  registration_no: z.string().trim().optional(),
  registration_expiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required').optional(),
  signature_url: z.string().optional().nullable(),
  specialities: z.array(z.string()).default([]),
});

export const OpdScheduleSlotSchema = z.object({
  day: z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']),
  start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  slot_minutes: z.number().int().min(5).max(120).default(15),
  room: z.string().optional(),
  breaks: z.array(z.object({ start: z.string(), end: z.string() })).default([]),
});

export const DoctorProfileSchema = z.object({
  on_letterhead: z.boolean().default(true),
  discount_limits: z.object({
    opd: z.number().min(0).max(100).default(0),
    ipd: z.number().min(0).max(100).default(0),
    surgery: z.number().min(0).max(100).default(0),
  }).default({ opd: 0, ipd: 0, surgery: 0 }),
  consultation_fee: z.number().min(0).default(0),
  follow_up_fee: z.number().min(0).default(0),
  emergency_fee: z.number().min(0).default(0),
  revenue_target: z.number().min(0).optional(),
  payout_rule_id: z.string().optional(),
  opd_schedule: z.array(OpdScheduleSlotSchema).default([]),
});

export const CounterProfileSchema = z.object({
  counters_allowed: z.array(z.string()).default([]),
  refund_limit: z.number().min(0).default(0),
  discount_limit: z.number().min(0).default(0),
});

export const UserProfileSchema = z.object({
  gender: z.enum(['male', 'female', 'other']).optional(),
  dob: z.string().optional(),
  photo_url: z.string().optional().nullable(),
  designation: z.string().optional(),
  reporting_to: z.string().optional().nullable(),
  joining_date: z.string().optional(),
  clinical: ClinicalProfileSchema.optional(),
  doctor: DoctorProfileSchema.optional(),
  counter: CounterProfileSchema.optional(),
}).passthrough();

export const CreateUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  mobile: z.string().trim().regex(/^[0-9]{10}$/, 'Must be a 10-digit mobile number'),
  role: z.string().min(2).max(50),
  subRole: z.string().max(50).optional().nullable(),
  roleId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  employeeCode: z.string().trim().max(30).optional().nullable(),
  profile: UserProfileSchema.default({}),
  extraAccess: z.record(z.string(), z.array(z.string())).default({}),
  loginChannels: z.array(z.enum(['web', 'doctor_app'])).default(['web']),
  password: z.string().min(6).optional(),
});

export const UpdateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  mobile: z.string().trim().regex(/^[0-9]{10}$/, 'Must be a 10-digit mobile number').optional(),
  subRole: z.string().max(50).optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  employeeCode: z.string().trim().max(30).optional().nullable(),
  profile: UserProfileSchema.optional(),
  loginChannels: z.array(z.enum(['web', 'doctor_app'])).optional(),
  exitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});

export const ChangeUserRoleSchema = z.object({
  role: z.string().min(2).max(50),
  roleId: z.string().uuid().optional().nullable(),
  subRole: z.string().max(50).optional().nullable(),
  reason: z.string().trim().min(3),
});

export const UpdateUserStatusSchema = z.object({
  status: z.enum(['active', 'inactive', 'locked']),
  handoverDoctorId: z.string().uuid().optional(),
  handoverNotes: z.string().optional(),
});

export const AssignExtraAccessSchema = z.object({
  extraAccess: z.record(z.string(), z.array(z.string())),
  reason: z.string().trim().min(3),
});

export const QueryUsersSchema = z.object({
  search: z.string().optional(),
  role: z.string().optional(),
  subRole: z.string().optional(),
  departmentId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  status: z.enum(['active', 'inactive', 'locked']).optional(),
  credentialExpiring: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
