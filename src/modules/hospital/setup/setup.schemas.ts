import { z } from 'zod';

export const ALLOWED_SETTINGS_SECTIONS = [
  'profile',
  'shifts',
  'escalation',
  'clinical',
  'billing',
  'cash_ledger',
  'pharmacy',
  'numbering',
  'print',
  'notifications',
  'live_tracking',
  'opd',
] as const;

export const SettingSectionParamSchema = z.object({
  section: z.enum(ALLOWED_SETTINGS_SECTIONS),
});

export const UpdateSettingSectionSchema = z.union([
  z.object({
    data: z.record(z.string(), z.unknown()),
  }),
  z.record(z.string(), z.unknown()),
]);

export const TestEscalationSchema = z.object({
  alertType: z.string().default('critical_lab_value'),
});

export const TestNotificationSchema = z.object({
  channel: z.enum(['email', 'sms', 'whatsapp']),
  target: z.string().min(3),
});

// ─── Locations ─────────────────────────────────────────────────────────────

export const LOCATION_TYPES = [
  'branch',
  'building',
  'floor',
  'ward',
  'room',
  'bed',
  'counter',
  'store',
  'ot',
  'queue_screen',
] as const;

export const BED_STATUSES = ['available', 'reserved', 'occupied', 'cleaning', 'blocked'] as const;

export const CreateLocationSchema = z.object({
  parentId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  locationType: z.enum(LOCATION_TYPES),
  code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(120),
  attributes: z.record(z.string(), z.unknown()).default({}),
  bedStatus: z.enum(BED_STATUSES).optional(),
}).refine(
  (data) => {
    if (data.locationType === 'bed') {
      return !!data.bedStatus;
    }
    return !data.bedStatus;
  },
  {
    message: 'bedStatus must be set if and only if locationType is bed',
    path: ['bedStatus'],
  },
);

export const UpdateLocationSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  code: z.string().trim().min(1).max(30).optional(),
  parentId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  attributes: z.record(z.string(), z.unknown()).optional(),
});

export const UpdateLocationStatusSchema = z.object({
  status: z.enum(['active', 'inactive']),
});

export const BulkBedSchema = z.object({
  roomId: z.string().uuid(),
  prefix: z.string().trim().min(1).max(15).default('BED-'),
  count: z.number().int().min(1).max(50),
  bedTypeCode: z.string().trim().min(1).max(30).default('general'),
  features: z.array(z.string()).default([]),
  dailyCharge: z.number().min(0).optional(),
});

export const BlockBedSchema = z.object({
  blockReason: z.string().trim().min(1).max(30),
  blockUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD date required').optional(),
});

export const QueryLocationsSchema = z.object({
  type: z.enum(LOCATION_TYPES).optional(),
  parentId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  status: z.enum(['active', 'inactive']).optional(),
  search: z.string().optional(),
});

// ─── Departments ───────────────────────────────────────────────────────────

export const DEPARTMENT_TYPES = ['clinical', 'diagnostic', 'support', 'admin'] as const;

export const CreateDepartmentSchema = z.object({
  code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(120),
  deptType: z.enum(DEPARTMENT_TYPES),
  specialityCode: z.string().trim().max(30).optional().nullable(),
  headUserId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  vitalsRequired: z.boolean().default(false),
});

export const UpdateDepartmentSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  code: z.string().trim().min(1).max(30).optional(),
  deptType: z.enum(DEPARTMENT_TYPES).optional(),
  specialityCode: z.string().trim().max(30).optional().nullable(),
  headUserId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  vitalsRequired: z.boolean().optional(),
});

export const UpdateDepartmentStatusSchema = z.object({
  status: z.enum(['active', 'inactive']),
});

export const QueryDepartmentsSchema = z.object({
  deptType: z.enum(DEPARTMENT_TYPES).optional(),
  branchId: z.string().uuid().optional(),
  status: z.enum(['active', 'inactive']).optional(),
  search: z.string().optional(),
});

// ─── Print Templates ───────────────────────────────────────────────────────

export const UpdatePrintTemplateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  subject: z.string().trim().max(200).optional().nullable(),
  body: z.string().min(1, 'Template body is required'),
  variables: z.array(z.string()).default([]),
  margins: z.record(z.string(), z.unknown()).optional(),
  header: z.record(z.string(), z.unknown()).optional(),
  footer: z.record(z.string(), z.unknown()).optional(),
});

export const PreviewPrintTemplateSchema = z.object({
  sampleData: z.record(z.string(), z.unknown()).default({}),
});
