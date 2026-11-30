import { z } from 'zod';

export const upgradeRequestSchema = z.object({
  requestedPlanId: z.string().uuid().optional(),
  notes: z.string().optional(),
  modules: z.array(z.string()).optional(),
  extraUsers: z.number().int().min(0).optional(),
  extraBeds: z.number().int().min(0).optional(),
});

export const createSupportTicketSchema = z.object({
  subject: z.string().min(5).max(200),
  description: z.string().min(10),
  category: z.enum(['login', 'billing', 'bug', 'data', 'training', 'feature_request', 'other']).default('other'),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
});

export const addTicketMessageSchema = z.object({
  text: z.string().min(1),
});
