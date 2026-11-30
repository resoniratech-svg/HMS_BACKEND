import { z } from 'zod';

export const PacsStudyReceivedSchema = z.object({
  accession: z.string().min(1, 'Accession number is required'),
  study_instance_uid: z.string().min(1, 'Study Instance UID is required'),
  series_count: z.number().int().nonnegative().optional(),
  image_count: z.number().int().nonnegative().optional(),
  viewer_url: z.string().url().optional(),
  modality: z.string().optional(),
  station_ae_title: z.string().optional(),
});
export type PacsStudyReceivedInput = z.infer<typeof PacsStudyReceivedSchema>;

export const PacsWorklistQuerySchema = z.object({
  machine: z.string().optional(),
  modality: z.string().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD format required').optional(),
});
export type PacsWorklistQuery = z.infer<typeof PacsWorklistQuerySchema>;
