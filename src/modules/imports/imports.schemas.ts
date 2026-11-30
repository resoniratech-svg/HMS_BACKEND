import { z } from 'zod';
import { IMPORT_TYPES } from '../../config/constants';

export const CreateImportSchema = z.object({
  hospitalId: z.string().uuid(),
  importType: z.enum(IMPORT_TYPES),
});

export const ImportFilterSchema = z.object({
  search: z.string().optional(),
  hospitalId: z.string().uuid().optional(),
  importType: z.enum(IMPORT_TYPES).optional(),
  status: z.enum(['uploaded', 'validated', 'importing', 'completed', 'failed', 'cancelled']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateImportInput = z.infer<typeof CreateImportSchema>;
export type ImportFilterInput = z.infer<typeof ImportFilterSchema>;
