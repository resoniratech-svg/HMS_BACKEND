import { z } from 'zod';

export const listCommissionsQuerySchema = z.object({
  status: z.enum(['draft', 'pending_approval', 'approved', 'paid', 'cancelled']).optional(),
  partnerId: z.string().uuid().optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dateFrom must be YYYY-MM-DD').optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dateTo must be YYYY-MM-DD').optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const shareStatementSchema = z.object({
  channel: z.enum(['whatsapp', 'email', 'sms']),
  recipient: z.string().optional().nullable(),
});

export const queryCommissionSchema = z.object({
  notes: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  partnerId: z.string().optional().nullable(),
  encounterId: z.string().optional().nullable(),
  discrepancyType: z.string().optional().nullable(),
}).passthrough();

export const createCommissionQuerySchema = queryCommissionSchema;
