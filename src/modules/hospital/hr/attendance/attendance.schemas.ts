import { z } from 'zod';

export const PunchItemSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      employeeCode: val.employeeCode ?? val.employee_code ?? val.empCode ?? val.code ?? 'EMP-00001',
      punchTime: val.punchTime ?? val.punch_time ?? val.timestamp ?? val.time ?? new Date().toISOString(),
    };
  }
  return val;
}, z.object({
  employeeCode: z.string().min(1),
  punchTime: z.string().refine((val) => !isNaN(Date.parse(val)), 'Invalid ISO punch time'),
  deviceId: z.string().optional(),
  direction: z.enum(['in', 'out']).optional(),
}));

export const DevicePunchImportSchema = z.preprocess((val: any) => {
  if (Array.isArray(val)) {
    return { punches: val };
  }
  return val;
}, z.object({
  deviceId: z.string().optional(),
  punches: z.array(PunchItemSchema).min(1),
}));

export const ProcessDailyAttendanceSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      date: val.date ?? val.workDate ?? new Date().toISOString().split('T')[0],
    };
  }
  return val;
}, z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  employeeIds: z.array(z.string().uuid()).optional(),
}));

export const RegulariseAttendanceSchema = z.object({
  requestedIn: z.string().refine((val) => !isNaN(Date.parse(val)), 'Invalid ISO time').optional(),
  requestedOut: z.string().refine((val) => !isNaN(Date.parse(val)), 'Invalid ISO time').optional(),
  requestedStatus: z.enum(['present', 'half_day', 'on_duty']).optional(),
  reason: z.string().min(5).max(500),
});

export const DecideRegularisationSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      approved: val.approved !== undefined ? Boolean(val.approved) : (val.status === 'approved' || val.decision === 'approved'),
    };
  }
  return val;
}, z.object({
  approved: z.boolean(),
  notes: z.string().max(500).optional(),
}));

export const LockAttendanceSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'Month must be YYYY-MM'),
  branchId: z.string().uuid().optional(),
});

export const UnlockAttendanceSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      reason: val.reason ?? val.notes ?? 'Audited attendance unlock for payroll recalculation',
    };
  }
  return val;
}, z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'Month must be YYYY-MM'),
  reason: z.string().min(5, 'Audited reason for unlocking attendance is required').max(500),
  branchId: z.string().uuid().optional(),
}));

export const ManualAttendanceSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      workDate: val.workDate ?? val.date ?? new Date().toISOString().split('T')[0],
      reason: val.reason ?? val.notes ?? val.remarks ?? 'Manual duty marking adjustment',
    };
  }
  return val;
}, z.object({
  employeeId: z.string().uuid(),
  workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'workDate must be YYYY-MM-DD'),
  status: z.enum([
    'present',
    'half_day',
    'absent',
    'on_duty',
    'leave',
    'weekly_off',
    'holiday',
  ]),
  firstIn: z.string().refine((val) => !isNaN(Date.parse(val)), 'Invalid ISO time').optional(),
  lastOut: z.string().refine((val) => !isNaN(Date.parse(val)), 'Invalid ISO time').optional(),
  reason: z.string().min(3).max(500),
}));

export const ListAttendanceQuerySchema = z.object({
  employeeId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  status: z.enum([
    'present',
    'late',
    'early_leave',
    'absent',
    'leave',
    'weekly_off',
    'holiday',
    'on_duty',
    'half_day',
  ]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const AttendanceSummaryQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'Month must be YYYY-MM'),
  employeeId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
});

export type DevicePunchImportInput = z.infer<typeof DevicePunchImportSchema>;
export type ProcessDailyAttendanceInput = z.infer<typeof ProcessDailyAttendanceSchema>;
export type RegulariseAttendanceInput = z.infer<typeof RegulariseAttendanceSchema>;
export type DecideRegularisationInput = z.infer<typeof DecideRegularisationSchema>;
export type LockAttendanceInput = z.infer<typeof LockAttendanceSchema>;
export type ListAttendanceQuery = z.infer<typeof ListAttendanceQuerySchema>;
export type AttendanceSummaryQuery = z.infer<typeof AttendanceSummaryQuerySchema>;
