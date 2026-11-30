import { z } from 'zod';

export const APPROVAL_TYPES = [
  'discount',
  'refund',
  'bill_cancellation',
  'credit_discharge',
  'write_off',
  'referral_commission',
  'expenditure',
  'cash_difference',
  'purchase_order',
  'stock_adjustment',
  'rate_exception',
] as const;

export const RequestApprovalSchema = z.object({
  approvalType: z.enum(APPROVAL_TYPES),
  sourceType: z.string().trim().min(2).max(30),
  sourceId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  amount: z.number().min(0).optional().nullable(),
  reason: z.string().trim().min(3, 'Detailed reason required'),
  payload: z.record(z.string(), z.unknown()).default({}),
});

export const DecideApprovalSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  comment: z.string().trim().min(2, 'Decision remarks required'),
});

export const DelegateApprovalSchema = z.object({
  delegatedTo: z.string().uuid(),
  delegatedUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?(\.\d+)?Z?)?$/, 'Valid ISO date required'),
  reason: z.string().trim().optional().default('Delegated approval'),
});

export const DelegateAuthoritySchema = z.object({
  delegatedTo: z.string().uuid('Invalid user ID for delegation'),
  delegatedUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?(\.\d+)?Z?)?$/, 'Valid ISO date required'),
  reason: z.string().trim().optional().default('Authority delegation during leave'),
});

export const QueryApprovalsSchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'cancelled', 'all']).default('pending'),
  approvalType: z.enum(APPROVAL_TYPES).optional(),
  branchId: z.string().uuid().optional(),
  search: z.string().optional(),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
