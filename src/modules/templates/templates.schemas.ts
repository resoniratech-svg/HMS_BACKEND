import { z } from 'zod';

export const CreateTemplateSchema = z.object({
  type: z.enum(['email', 'sms', 'whatsapp', 'print', 'role', 'in_app']),
  code: z.string().trim().min(1).max(50).toUpperCase().regex(/^[A-Z0-9_]+$/, 'Uppercase letters, digits and underscore only'),
  name: z.string().trim().min(1).max(120),
  subject: z.string().max(200).optional(),
  body: z.string().min(1),
  // Left out: taken from the {{variables}} used in the subject and body
  variables: z.array(z.string().regex(/^\w+$/)).optional(),
  dltTemplateId: z.string().max(50).optional(),
  status: z.enum(['active', 'inactive']).default('active'),
});

// Type and code identify a template and cannot change after creation
export const UpdateTemplateSchema = CreateTemplateSchema.omit({ type: true, code: true }).partial();

export const TemplateStatusSchema = z.object({ status: z.enum(['active', 'inactive']) });

export const TemplateFilterSchema = z.object({
  type: z.enum(['email', 'sms', 'whatsapp', 'print', 'role', 'in_app']).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateTemplateInput = z.infer<typeof CreateTemplateSchema>;
export type UpdateTemplateInput = z.infer<typeof UpdateTemplateSchema>;
export type TemplateFilterInput = z.infer<typeof TemplateFilterSchema>;
