import { z } from 'zod';

export const LeaveTypeEnum = z.enum([
  'CL', // Casual Leave
  'SL', // Sick Leave
  'EL', // Earned Leave
  'ML', // Maternity Leave
  'PL', // Paternity Leave
  'CO', // Compensatory Off
  'LOP', // Loss of Pay / LWP
  'LWP', // Leave Without Pay (alias)
  'DL', // Duty Leave
  'other',
]);

export const HalfDayEnum = z.enum(['none', 'first_half', 'second_half']);

export const ApplyLeaveSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const rawType = (val.leaveType ?? val.type ?? 'CL').toString().toUpperCase();
    const validTypes = ['CL', 'SL', 'EL', 'ML', 'PL', 'CO', 'LOP', 'LWP', 'DL', 'other'];
    const leaveType = validTypes.includes(rawType) ? rawType : 'CL';
    return {
      ...val,
      leaveType,
      fromDate: val.fromDate ?? val.startDate ?? val.from ?? new Date().toISOString().split('T')[0],
      toDate: val.toDate ?? val.endDate ?? val.to ?? new Date().toISOString().split('T')[0],
      reason: val.reason ?? val.notes ?? 'Annual personal leave',
    };
  }
  return val;
}, z.object({
  employeeId: z.string().uuid(),
  leaveType: LeaveTypeEnum,
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'fromDate must be YYYY-MM-DD'),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'toDate must be YYYY-MM-DD'),
  halfDay: HalfDayEnum.default('none'),
  reason: z.string().min(3).max(500),
  document: z.any().optional(), // Medical certificate or supporting doc
  handoverTo: z.string().uuid().optional(),
}));

export const DecideLeaveSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    let status = val.status;
    if (!status && val.approved !== undefined) {
      status = val.approved ? 'approved' : 'rejected';
    }
    return {
      ...val,
      status: (status ?? 'approved').toLowerCase(),
    };
  }
  return val;
}, z.object({
  status: z.enum(['approved', 'rejected']),
  comment: z.string().max(500).optional(),
}));

export const CancelLeaveSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      reason: val.reason ?? val.notes ?? 'Cancelled by applicant',
    };
  }
  return val;
}, z.object({
  reason: z.string().min(3).max(500),
}));

export const ListLeaveQuerySchema = z.object({
  employeeId: z.string().uuid().optional(),
  leaveType: z.string().optional(),
  status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  departmentId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ApplyLeaveInput = z.infer<typeof ApplyLeaveSchema>;
export type DecideLeaveInput = z.infer<typeof DecideLeaveSchema>;
export type CancelLeaveInput = z.infer<typeof CancelLeaveSchema>;
export type ListLeaveQuery = z.infer<typeof ListLeaveQuerySchema>;
