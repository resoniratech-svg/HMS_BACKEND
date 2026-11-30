import { z } from 'zod';

export const ORDER_TYPES = [
  'lab',
  'radiology',
  'procedure',
  'diet',
  'nursing_task',
  'consult',
  'blood',
] as const;

export type OrderType = (typeof ORDER_TYPES)[number];

export const SingleOrderItemSchema = z.object({
  orderType: z.enum(ORDER_TYPES),
  serviceCode: z.string().min(1).max(40),
  serviceName: z.string().min(1).max(200),
  priority: z.enum(['routine', 'urgent', 'stat']).optional().default('routine'),
  clinicalQuestion: z.string().optional().nullable(),
  consultToUserId: z.string().uuid().optional().nullable(),
  consultSpeciality: z.string().max(30).optional().nullable(),
  rate: z.number().nonnegative().optional(),
  details: z.record(z.string(), z.any()).optional().default({}),
});

export const CreateOrderSchema = SingleOrderItemSchema.extend({
  encounterId: z.string().uuid(),
  patientId: z.string().uuid().optional(),
});

export const BulkOrdersSchema = z.object({
  encounterId: z.string().uuid(),
  patientId: z.string().uuid().optional(),
  orders: z.array(SingleOrderItemSchema).min(1, 'At least one order item is required'),
});

export const CriticalAckSchema = z.object({
  comment: z.string().optional().nullable(),
});

export const ReviewResultSchema = z.object({
  comment: z.string().optional().nullable(),
});

export const SaveOrderSetSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.items && Array.isArray(copy.orders)) {
      copy.items = copy.orders;
    }
    return copy;
  }
  return val;
}, z.object({
  name: z.string().min(1).max(120),
  description: z.string().optional().nullable(),
  items: z.array(SingleOrderItemSchema).min(1, 'At least one order item required in set'),
  shared: z.boolean().optional().default(false),
}));

export const ConsultReplySchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.content) copy.content = {};
    if (copy.findings) copy.content.findings = copy.findings;
    if (copy.recommendations) copy.content.recommendations = copy.recommendations;
    if (!copy.freeText && (copy.findings || copy.recommendations)) {
      copy.freeText = [copy.findings, copy.recommendations].filter(Boolean).join('\n\n');
    }
    return copy;
  }
  return val;
}, z.object({
  content: z.record(z.string(), z.any()).default({}),
  freeText: z.string().optional().nullable(),
}));

export type CreateOrderInput = z.input<typeof CreateOrderSchema>;
export type BulkOrdersInput = z.input<typeof BulkOrdersSchema>;
export type CriticalAckInput = z.input<typeof CriticalAckSchema>;
export type ReviewResultInput = z.input<typeof ReviewResultSchema>;
export type SaveOrderSetInput = z.input<typeof SaveOrderSetSchema>;
export type ConsultReplyInput = z.input<typeof ConsultReplySchema>;
