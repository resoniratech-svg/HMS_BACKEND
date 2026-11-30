import { z } from 'zod';

export const ListEmployeesQuerySchema = z.object({
  status: z.enum(['active', 'on_notice', 'exited', 'all']).optional(),
  role: z.string().optional(),
  department: z.string().optional(),
  branch: z.string().uuid().optional(),
  type: z.enum(['permanent', 'contract', 'consultant', 'visiting', 'trainee']).optional(),
  q: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const CreateEmployeeSchema = z.object({
  fullName: z.string().min(1, 'Full name is required').max(150),
  gender: z.enum(['male', 'female', 'other']).optional(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dob must be YYYY-MM-DD').optional(),
  mobile: z.string().min(10).max(15).optional(),
  email: z.string().email().optional(),
  branchId: z.string().uuid().optional(),
  personal: z.record(z.string(), z.unknown()).default({}),
  job: z
    .object({
      role_code: z.string().optional(),
      sub_role: z.string().optional(),
      department_id: z.string().optional(),
      department: z.string().optional(),
      designation: z.string().optional(),
      reporting_to: z.string().optional(),
      employment_type: z.enum(['permanent', 'contract', 'consultant', 'visiting', 'trainee']).default('permanent'),
      probation_end: z.string().optional(),
      probation_months: z.coerce.number().optional(),
      weekly_off_pattern: z.string().default('sunday'),
      eligible_areas: z.array(z.string()).default([]),
      skills: z.array(z.string()).default([]),
    })
    .default({ employment_type: 'permanent', weekly_off_pattern: 'sunday', eligible_areas: [], skills: [] }),
  joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'joiningDate must be YYYY-MM-DD').optional(),
  statutory: z
    .object({
      pan: z.string().optional(),
      aadhaar: z.string().optional(),
      uan: z.string().optional(),
      pf_no: z.string().optional(),
      esi_no: z.string().optional(),
    })
    .optional(),
  bank: z
    .object({
      account_no: z.string().optional(),
      ifsc: z.string().optional(),
      bank: z.string().optional(),
      holder_name: z.string().optional(),
      branch: z.string().optional(),
    })
    .optional(),
  salary: z.preprocess((val) => {
    if (!val) return [];
    if (Array.isArray(val)) return val;
    if (typeof val === 'object') return [val];
    return val;
  }, z.array(z.record(z.string(), z.unknown())).default([])),
  userId: z.string().uuid().optional(),
});

export const UpdateEmployeeSchema = z.object({
  fullName: z.string().min(1).max(150).optional(),
  gender: z.enum(['male', 'female', 'other']).optional(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  mobile: z.string().min(10).max(15).optional(),
  email: z.string().email().optional(),
  branchId: z.string().uuid().nullable().optional(),
  personal: z.record(z.string(), z.unknown()).optional(),
  job: z.record(z.string(), z.unknown()).optional(),
  joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(['active', 'on_notice', 'exited']).optional(),
  reason: z.string().optional(),
});

export const UpdateProtectedDataSchema = z.object({
  statutory: z
    .object({
      pan: z.string().optional(),
      aadhaar: z.string().optional(),
      uan: z.string().optional(),
      pf_no: z.string().optional(),
      esi_no: z.string().optional(),
    })
    .optional(),
  bank: z
    .object({
      account_no: z.string().optional(),
      ifsc: z.string().optional(),
      bank: z.string().optional(),
      holder_name: z.string().optional(),
      branch: z.string().optional(),
    })
    .optional(),
  reason: z.string().min(1, 'Audit reason is required for updating protected statutory/bank details'),
});

export const AddDocumentSchema = z.object({
  type: z.string().min(1),
  title: z.string().min(1),
  fileUrl: z.string().min(1),
  meta: z.record(z.string(), z.unknown()).default({}),
});

export const LinkUserSchema = z.object({
  userId: z.string().min(1, 'Valid userId is required'),
});

export const LoginRequestSchema = z.object({
  role: z.string().min(1, 'role is required'),
  subRole: z.string().optional(),
  departmentId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  notes: z.string().optional(),
});

export const ChangeRequestSchema = z.object({
  role: z.string().optional(),
  subRole: z.string().optional(),
  departmentId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  reason: z.string().min(1, 'reason is required'),
});

export const ReferralsQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
});
