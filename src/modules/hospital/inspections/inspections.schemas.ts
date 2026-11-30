import { z } from 'zod';

export const CreateComplianceRecordSchema = z.object({
  recordType: z.enum(['inspection', 'licence']),
  category: z.enum(['external', 'internal']).optional().nullable(),
  authority: z.string().trim().max(120).optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  area: z.string().trim().max(120).optional().nullable(),
  title: z.string().trim().min(3).max(200),
  inspector: z
    .union([
      z.string(),
      z.record(z.string(), z.unknown()),
    ])
    .optional()
    .default({}),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required').optional(),
  checklistCode: z.string().trim().max(60).optional().nullable(),
  checklistAnswers: z.array(z.record(z.string(), z.unknown())).default([]),
  scorePercent: z.number().min(0).max(100).optional().nullable(),
  result: z.enum(['passed', 'passed_with_observations', 'failed']).optional().nullable(),
  findings: z
    .array(
      z.union([
        z.string(),
        z.record(z.string(), z.unknown()),
      ]),
    )
    .default([]),
  licenceNumber: z.string().trim().max(60).optional().nullable(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required').optional().nullable(),
  nextDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required').optional().nullable(),
  reminderDays: z.array(z.number().int()).default([30, 7, 1]),
  attachments: z.array(z.record(z.string(), z.unknown())).default([]),
});

export const UpdateComplianceRecordSchema = CreateComplianceRecordSchema.partial();

export const AddAttachmentSchema = z.object({
  name: z.string().trim().min(1),
  url: z.string().trim().min(1),
  fileType: z.string().optional(),
  uploadedAt: z.string().optional(),
});

export const CreateActionItemSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().optional(),
  assignedUserId: z.string().uuid().optional().nullable(),
  assignedRoleCode: z.string().trim().optional().nullable(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  dueAt: z.string().datetime().optional().nullable(),
  findingIndex: z.number().int().optional(),
});

export const CloseComplianceRecordSchema = z.object({
  comment: z.string().trim().optional(),
});

export const QueryComplianceSchema = z.object({
  type: z.enum(['inspection', 'licence', 'all']).default('all'),
  category: z.enum(['external', 'internal', 'all']).default('all'),
  status: z.enum(['open', 'closed', 'active', 'expired', 'all']).default('all'),
  departmentId: z.string().uuid().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
