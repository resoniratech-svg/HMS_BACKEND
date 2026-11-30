import { z } from 'zod';

export const PRINT_TYPES = [
  'wristband',
  'sample_label',
  'receipt',
  'bill',
  'prescription',
  'discharge_summary',
  'lab_report',
  'radiology_report',
  'admission_forms',
  'consent',
  'ledger',
  'voucher',
  'payslip',
  'generic',
] as const;

export const PlaceTypeMappingSchema = z.object({
  device_id: z.string().uuid(),
  paper_size: z.string().max(30).optional().nullable(),
  label_size: z.string().max(30).optional().nullable(),
});

export const UpdatePlaceMappingSchema = z.object({
  default_printer_id: z.string().uuid().optional().nullable(),
  backup_printer_id: z.string().uuid().optional().nullable(),
  by_type: z.record(z.string(), PlaceTypeMappingSchema).optional().default({}),
});

export const CopyMappingSchema = z.object({
  fromLocationId: z.string().uuid(),
  toLocationIds: z.array(z.string().uuid()).min(1, 'At least one target location ID required'),
});

export const TestPrintSchema = z.object({
  printType: z.enum(PRINT_TYPES).default('generic'),
});

export const ResolveMappingQuerySchema = z.object({
  locationId: z.string().uuid(),
  printType: z.enum(PRINT_TYPES).default('generic'),
});

export type UpdatePlaceMappingInput = z.infer<typeof UpdatePlaceMappingSchema>;
export type CopyMappingInput = z.infer<typeof CopyMappingSchema>;
export type TestPrintInput = z.infer<typeof TestPrintSchema>;
export type ResolveMappingQuery = z.infer<typeof ResolveMappingQuerySchema>;
