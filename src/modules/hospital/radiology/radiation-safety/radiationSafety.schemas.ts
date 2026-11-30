import { z } from 'zod';

export const CreateStaffDoseRecordSchema = z
  .object({
    user_id: z.string().uuid('Staff member UUID is required'),
    badge_no: z.string().min(1, 'TLD Badge number is required'),
    period_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD format required'),
    period_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD format required'),
    dose_msv: z.number().nonnegative('Dose in mSv must be non-negative'),
    report_file: z.record(z.string(), z.any()).optional(),
    notes: z.string().optional(),
  })
  .refine((data) => new Date(data.period_to) >= new Date(data.period_from), {
    message: 'period_to must be on or after period_from',
    path: ['period_to'],
  });
export type CreateStaffDoseRecordInput = z.infer<typeof CreateStaffDoseRecordSchema>;

export const BulkDoseRecordSchema = z.object({
  records: z.array(CreateStaffDoseRecordSchema).min(1, 'At least one dose record is required'),
});
export type BulkDoseRecordInput = z.infer<typeof BulkDoseRecordSchema>;

export const DoseQuerySchema = z.object({
  user_id: z.string().uuid().optional(),
  badge_no: z.string().optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  over_limit: z.preprocess((val) => (val === 'true' ? true : val === 'false' ? false : val), z.boolean().optional()),
});
export type DoseQuery = z.infer<typeof DoseQuerySchema>;
