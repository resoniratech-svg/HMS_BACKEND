import { z } from 'zod';

export const listApprovalsQuerySchema = z.object({
  approvalType: z.string().optional(),
  status: z.enum(['pending', 'approved', 'rejected', 'forwarded', 'all']).default('pending').optional(),
  page: z.coerce.number().min(1).default(1).optional(),
  limit: z.coerce.number().min(1).max(100).default(20).optional(),
});

export type ListApprovalsQuery = z.infer<typeof listApprovalsQuerySchema>;

export const decideApprovalSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  comment: z.string().min(3, 'Comment must be at least 3 characters long').max(1000),
});

export type DecideApprovalInput = z.infer<typeof decideApprovalSchema>;

export const forwardApprovalSchema = z.object({
  reason: z.string().min(3, 'Reason must be at least 3 characters long').max(1000),
  targetRole: z.string().max(50).default('hospital_admin').optional(),
});

export type ForwardApprovalInput = z.infer<typeof forwardApprovalSchema>;
