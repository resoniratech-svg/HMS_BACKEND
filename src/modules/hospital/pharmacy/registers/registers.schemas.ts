import { z } from 'zod';

export const GetStatutoryRegisterQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  format: z.enum(['json', 'pdf']).optional().default('json'),
});

export type GetStatutoryRegisterQueryInput = z.input<typeof GetStatutoryRegisterQuerySchema>;
