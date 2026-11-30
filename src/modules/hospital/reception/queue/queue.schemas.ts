import { z } from 'zod';

export const IssueWalkinTokenSchema = z.object({
  patientId: z.string().uuid('Patient ID must be a valid UUID'),
  doctorId: z.string().uuid('Doctor ID must be a valid UUID'),
  departmentId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  priority: z.enum(['routine', 'urgent', 'emergency']).default('routine'),
  visitKind: z.enum(['new', 'follow_up', 'free_follow_up']).default('new'),
  counterRoom: z.string().optional(),
  payer: z.record(z.string(), z.any()).optional().default({ type: 'cash' }),
  referral: z.record(z.string(), z.any()).optional().default({ type: 'self' }),
});

export const CallNextSchema = z.object({
  doctorId: z.string().uuid('Doctor ID must be a valid UUID'),
  counterRoom: z.string().optional(),
});

export const QueueActionSchema = z.object({
  reason: z.string().optional(),
  counterRoom: z.string().optional(),
});

export const LiveBoardQuerySchema = z.object({
  doctorId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
});

export const PublicDisplayQuerySchema = z.object({
  hospitalId: z.string().uuid().optional(),
  doctorId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  room: z.string().optional(),
});
