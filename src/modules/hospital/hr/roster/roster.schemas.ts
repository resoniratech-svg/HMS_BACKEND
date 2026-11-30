import { z } from 'zod';

export const AreaTypeEnum = z.enum([
  'ward',
  'icu',
  'nicu',
  'ot',
  'emergency',
  'opd',
  'reception',
  'pharmacy',
  'lab',
  'radiology',
  'accounts',
  'mod',
  'it',
  'housekeeping',
  'other',
]);

export const DutyKindEnum = z.enum(['shift', 'on_call', 'backup_on_call']);

export const ShiftStatusEnum = z.enum(['draft', 'published', 'swapped', 'cancelled']);

export const ListRosterQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  dutyDate: z.string().optional(),
  periodKey: z.string().optional(),
  status: z.enum(['draft', 'published', 'swapped', 'cancelled', 'all']).default('all'),
  areaType: AreaTypeEnum.optional(),
  areaId: z.string().uuid().optional(),
  roleGroup: z.string().optional(),
  employeeId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  dutyKind: DutyKindEnum.optional(),
  specialityCode: z.string().optional(),
  absent: z.coerce.boolean().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const CreateRosterShiftSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const dutyDate = val.dutyDate ?? val.date ?? new Date().toISOString().split('T')[0];
    const shiftName = val.shiftName ?? val.shiftType ?? 'General Shift';
    let startsAt = val.startsAt;
    let endsAt = val.endsAt;
    if (!startsAt && val.startTime) {
      startsAt = `${dutyDate}T${val.startTime.includes(':') ? (val.startTime.length === 5 ? val.startTime + ':00' : val.startTime) : val.startTime}:00.000Z`;
    }
    if (!endsAt && val.endTime) {
      endsAt = `${dutyDate}T${val.endTime.includes(':') ? (val.endTime.length === 5 ? val.endTime + ':00' : val.endTime) : val.endTime}:00.000Z`;
    }
    const rawArea = (val.areaType ?? val.ward ?? 'ward').toLowerCase();
    const validAreaType = [
      'ward', 'icu', 'nicu', 'ot', 'emergency', 'opd', 'reception', 'pharmacy',
      'lab', 'radiology', 'accounts', 'mod', 'it', 'housekeeping', 'other'
    ].includes(rawArea) ? rawArea : 'ward';

    return {
      ...val,
      roleGroup: val.roleGroup ?? val.department ?? 'doctor',
      dutyDate,
      shiftName,
      startsAt: startsAt ?? `${dutyDate}T08:00:00.000Z`,
      endsAt: endsAt ?? `${dutyDate}T16:00:00.000Z`,
      areaType: validAreaType,
    };
  }
  return val;
}, z.object({
  employeeId: z.string().uuid('Valid employeeId is required'),
  userId: z.string().uuid().optional(),
  roleGroup: z.string().min(1, 'roleGroup is required'),
  dutyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dutyDate must be YYYY-MM-DD'),
  shiftName: z.string().min(1, 'shiftName is required'),
  startsAt: z.string().datetime({ offset: true }).or(z.string()),
  endsAt: z.string().datetime({ offset: true }).or(z.string()),
  areaType: AreaTypeEnum.default('ward'),
  areaIds: z.array(z.string().uuid()).default([]),
  wardIds: z.array(z.string().uuid()).default([]),
  specialityCode: z.string().optional(),
  dutyKind: DutyKindEnum.default('shift'),
  periodKey: z.string().optional(),
  status: z.enum(['draft', 'published']).default('draft'),
  onCall: z.boolean().default(false),
  overrideReason: z.string().optional(),
}));

export const BatchCreateRosterSchema = z.object({
  shifts: z.array(CreateRosterShiftSchema).min(1, 'At least one shift is required'),
  periodKey: z.string().optional(),
  status: z.enum(['draft', 'published']).default('draft'),
});

export const UpdateRosterShiftSchema = z.object({
  employeeId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  roleGroup: z.string().optional(),
  dutyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  shiftName: z.string().optional(),
  startsAt: z.string().datetime({ offset: true }).or(z.string()).optional(),
  endsAt: z.string().datetime({ offset: true }).or(z.string()).optional(),
  areaType: AreaTypeEnum.optional(),
  areaIds: z.array(z.string().uuid()).optional(),
  wardIds: z.array(z.string().uuid()).optional(),
  specialityCode: z.string().optional(),
  dutyKind: DutyKindEnum.optional(),
  periodKey: z.string().optional(),
  status: ShiftStatusEnum.optional(),
  onCall: z.boolean().optional(),
  overrideReason: z.string().optional(),
});

export const ValidateRosterSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const dutyDate = val.dutyDate ?? val.date ?? new Date().toISOString().split('T')[0];
    let startsAt = val.startsAt;
    let endsAt = val.endsAt;
    if (!startsAt && val.startTime) startsAt = `${dutyDate}T${val.startTime}:00.000Z`;
    if (!endsAt && val.endTime) endsAt = `${dutyDate}T${val.endTime}:00.000Z`;
    return {
      ...val,
      roleGroup: val.roleGroup ?? val.department ?? 'doctor',
      dutyDate,
      startsAt: startsAt ?? `${dutyDate}T08:00:00.000Z`,
      endsAt: endsAt ?? `${dutyDate}T16:00:00.000Z`,
    };
  }
  return val;
}, z.object({
  employeeId: z.string().uuid(),
  roleGroup: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  dutyDate: z.string(),
  areaType: AreaTypeEnum.default('ward'),
  areaIds: z.array(z.string().uuid()).default([]),
  dutyKind: DutyKindEnum.default('shift'),
  ignoreShiftId: z.string().uuid().optional(),
}));

export const SuggestCandidateSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const dutyDate = val.dutyDate ?? val.date ?? new Date().toISOString().split('T')[0];
    let startsAt = val.startsAt;
    let endsAt = val.endsAt;
    if (!startsAt && val.startTime) startsAt = `${dutyDate}T${val.startTime}:00.000Z`;
    if (!endsAt && val.endTime) endsAt = `${dutyDate}T${val.endTime}:00.000Z`;
    return {
      ...val,
      roleGroup: val.roleGroup ?? val.department ?? 'doctor',
      startsAt: startsAt ?? `${dutyDate}T08:00:00.000Z`,
      endsAt: endsAt ?? `${dutyDate}T16:00:00.000Z`,
    };
  }
  return val;
}, z.object({
  roleGroup: z.string().min(1, 'roleGroup is required'),
  startsAt: z.string().min(1),
  endsAt: z.string().min(1),
  areaType: AreaTypeEnum.default('ward'),
  areaIds: z.array(z.string().uuid()).default([]),
  limit: z.coerce.number().int().min(1).max(20).default(5),
}));

export const PublishRosterSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      from: val.from ?? val.startDate ?? '2026-11-01',
      to: val.to ?? val.endDate ?? '2026-11-30',
    };
  }
  return val;
}, z.object({
  periodKey: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  shiftIds: z.array(z.string().uuid()).optional(),
  overrideReason: z.string().optional(),
}));

export const MarkAbsentSchema = z.object({
  reason: z.string().min(1, 'Absence reason is required'),
});

export const ReplaceShiftSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      replacementEmployeeId: val.replacementEmployeeId ?? val.replacement_employee_id ?? val.employeeId,
    };
  }
  return val;
}, z.object({
  replacementEmployeeId: z.string().uuid('replacementEmployeeId is required'),
  reason: z.string().optional(),
}));

export const RequestSwapSchema = z
  .object({
    myShiftId: z.string().optional(),
    requesterRosterId: z.string().optional(),
    targetShiftId: z.string().optional(),
    targetRosterId: z.string().optional(),
    reason: z.string().min(1, 'Swap reason is required'),
  })
  .refine(
    (data) => (data.myShiftId || data.requesterRosterId) && (data.targetShiftId || data.targetRosterId),
    { message: 'Both myShiftId (or requesterRosterId) and targetShiftId (or targetRosterId) are required' },
  );

export const DecideSwapSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const approved = val.approved !== undefined ? Boolean(val.approved) : (val.status === 'approved' || val.decision === 'approved');
    return {
      ...val,
      approved,
      notes: val.notes ?? val.remarks ?? val.comment,
    };
  }
  return val;
}, z.object({
  approved: z.boolean(),
  notes: z.string().optional(),
}));

export const ReplicateRosterSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      sourceFrom: val.sourceFrom ?? val.sourceStartDate ?? val.from,
      sourceTo: val.sourceTo ?? val.sourceEndDate ?? val.to,
      targetFrom: val.targetFrom ?? val.targetStartDate ?? val.targetDate,
    };
  }
  return val;
}, z.object({
  sourceFrom: z.string().min(1, 'sourceFrom date is required (YYYY-MM-DD)'),
  sourceTo: z.string().min(1, 'sourceTo date is required (YYYY-MM-DD)'),
  targetFrom: z.string().min(1, 'targetFrom date is required (YYYY-MM-DD)'),
  areaType: AreaTypeEnum.optional(),
  roleGroup: z.string().optional(),
  status: z.enum(['draft', 'published']).default('draft'),
}));

export const CoverageQuerySchema = z.object({
  from: z.string().min(1, 'from date is required (YYYY-MM-DD)'),
  to: z.string().min(1, 'to date is required (YYYY-MM-DD)'),
  areaType: AreaTypeEnum.optional(),
  areaId: z.string().uuid().optional(),
});
