import { z } from 'zod';

export const ROUND_TYPES = ['night', 'clinical', 'operational', 'safety', 'executive', 'handover'] as const;

export const listRoundsQuerySchema = z.object({
  status: z.enum(['active', 'done', 'all']).default('all').optional(),
  roundType: z.enum(ROUND_TYPES).optional(),
  page: z.coerce.number().min(1).default(1).optional(),
  limit: z.coerce.number().min(1).max(100).default(20).optional(),
});

export type ListRoundsQuery = z.infer<typeof listRoundsQuerySchema>;

export const startRoundSchema = z.object({
  roundType: z.enum(ROUND_TYPES).default('night'),
  title: z.string().min(3, 'Round title required').max(150),
  areasPlanned: z.array(z.string()).default([]),
  notes: z.string().max(1000).optional(),
});

export type StartRoundInput = z.infer<typeof startRoundSchema>;

export const recordCheckpointSchema = z.object({
  areaName: z.string().min(2, 'Area name required').max(150),
  locationId: z.string().uuid().optional(),
  status: z.enum(['ok', 'issue', 'attention_required']),
  observation: z.string().min(3, 'Observation required').max(2000),
  photos: z.array(z.string()).default([]).optional(),
});

export type RecordCheckpointInput = z.infer<typeof recordCheckpointSchema>;

export const createRoundIssueTaskSchema = z.object({
  locationId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  title: z.string().min(3, 'Task title required').max(200),
  description: z.string().min(5, 'Detailed description required').max(2000),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('urgent'),
  assignedUserId: z.string().uuid().optional(),
  assignedRoleCode: z.string().max(50).optional(),
  dueInMinutes: z.number().int().min(15).max(1440).default(120).optional(),
  photos: z.array(z.string()).default([]).optional(),
});

export type CreateRoundIssueTaskInput = z.infer<typeof createRoundIssueTaskSchema>;

export const completeRoundSchema = z.object({
  summary: z.string().min(5, 'Round summary required').max(2000),
  recommendations: z.string().max(2000).optional(),
});

export type CompleteRoundInput = z.infer<typeof completeRoundSchema>;
