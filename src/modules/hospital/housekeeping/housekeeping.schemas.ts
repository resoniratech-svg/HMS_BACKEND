import { z } from 'zod';

export const CreateTaskSchema = z.object({
  taskType: z
    .enum(['housekeeping', 'mrd_deficiency', 'inspection_action', 'other'])
    .default('housekeeping'),
  title: z.string().trim().min(3).max(200),
  locationId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  sourceType: z.string().trim().max(30).optional().nullable(),
  sourceId: z.string().uuid().optional().nullable(),
  details: z.record(z.string(), z.unknown()).default({}),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  assignedUserId: z.string().uuid().optional().nullable(),
  assignedRoleCode: z.string().trim().max(50).optional().nullable(),
  dueAt: z.string().datetime().optional().nullable(),
  comment: z.string().trim().optional().nullable(),
});

export const AssignTaskSchema = z.object({
  assignedUserId: z.string().uuid().optional().nullable(),
  assignedRoleCode: z.string().trim().max(50).optional().nullable(),
});

export const CompleteTaskSchema = z.object({
  comment: z.string().trim().optional(),
});

export const VerifyTaskSchema = z.object({
  comment: z.string().trim().optional(),
});

export const ReopenTaskSchema = z.object({
  reason: z.string().trim().min(3, 'Reopen reason required'),
});

export const EscalateTaskSchema = z.object({
  reason: z.string().trim().min(3, 'Escalation reason required'),
});

export const AddTaskProofSchema = z.object({
  url: z.string().trim().min(1),
  name: z.string().trim().optional(),
  comment: z.string().trim().optional(),
});

export const BedReleasedSchema = z.object({
  bedId: z.string().uuid(),
  reason: z.string().trim().default('Patient discharge cleaning'),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  assignedUserId: z.string().uuid().optional().nullable(),
});

export const QueryTasksSchema = z.object({
  type: z.enum(['housekeeping', 'mrd_deficiency', 'inspection_action', 'other', 'all']).default('all'),
  status: z.enum(['pending', 'in_progress', 'done', 'verified', 'closed', 'reopened', 'cancelled', 'all']).default('all'),
  priority: z.enum(['low', 'normal', 'high', 'urgent', 'all']).default('all'),
  locationId: z.string().uuid().optional(),
  assignedUserId: z.string().uuid().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
