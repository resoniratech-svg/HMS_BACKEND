import { z } from 'zod';

export const listEscalationsQuerySchema = z.object({
  status: z.enum(['open', 'acknowledged', 'closed', 'all']).optional(),
  type: z.string().optional(),
  area: z.string().optional(),
  limit: z.coerce.number().min(1).max(100).default(50),
  offset: z.coerce.number().min(0).default(0),
});

export const callEscalationSchema = z.object({
  toUserId: z.string().uuid().optional(),
  phoneNumber: z.string().min(5).max(25).optional(),
  recipientName: z.string().min(1).max(100).optional(),
  purpose: z.string().min(2).max(255),
  result: z.string().min(2),
});

export const assignEscalationSchema = z.object({
  userId: z.string().uuid(),
  note: z.string().optional(),
});

export const actionEscalationSchema = z.object({
  note: z.string().min(2),
});

export const closeEscalationSchema = z.object({
  actionNote: z.string().min(2, 'actionNote is required to close an alert at MOD level'),
});

export type ListEscalationsQuery = z.infer<typeof listEscalationsQuerySchema>;
export type CallEscalationInput = z.infer<typeof callEscalationSchema>;
export type AssignEscalationInput = z.infer<typeof assignEscalationSchema>;
export type ActionEscalationInput = z.infer<typeof actionEscalationSchema>;
export type CloseEscalationInput = z.infer<typeof closeEscalationSchema>;
