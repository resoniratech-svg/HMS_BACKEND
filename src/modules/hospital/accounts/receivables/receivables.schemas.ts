import { z } from 'zod';

export const ListReceivablesQuerySchema = z.object({
  payerType: z.enum(['insurance', 'scheme', 'corporate', 'patient']).optional(),
  bucket: z.enum(['0-30', '31-60', '61-90', '90+']).optional(),
  payerPartyId: z.string().uuid().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const SendReceivableReminderSchema = z.object({
  refId: z.string().uuid('Reference ID is required'),
  refType: z.enum(['payer_case', 'corporate_invoice', 'patient_due']),
  reminderType: z.enum(['first_reminder', 'second_reminder', 'final_notice']).default('first_reminder'),
  channel: z.enum(['email', 'sms', 'whatsapp', 'formal_letter']).default('email'),
  recipient: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

export const ReceivableWriteOffRequestSchema = z.object({
  refId: z.string().uuid('Reference ID is required'),
  refType: z.enum(['payer_case', 'corporate_invoice', 'patient_due']),
  amount: z.number().positive('Write-off amount must be greater than zero'),
  reason: z.string().trim().min(5, 'Detailed write-off reason is required'),
  notes: z.string().trim().optional(),
});
