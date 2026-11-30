import { z } from 'zod';

export const RegisterReadingPartnerSchema = z.object({
  code: z.string().min(2).max(30).regex(/^[A-Z0-9_-]+$/i, 'Code must be alphanumeric with underscores or dashes'),
  name: z.string().min(2).max(150),
  gstin: z.string().max(15).optional(),
  contact: z
    .object({
      email: z.string().email().optional(),
      phone: z.string().optional(),
      contact_person: z.string().optional(),
      address: z.string().optional(),
    })
    .default({}),
  attributes: z
    .object({
      modalities: z.array(z.string()).default([]),
      default_tat_hours: z.number().positive().default(4),
      fee_schedule: z.record(z.string(), z.number()).optional(),
      telerad_ae_title: z.string().optional(),
      api_endpoint: z.string().url().optional(),
    })
    .default({
      modalities: [],
      default_tat_hours: 4,
    }),
});
export type RegisterReadingPartnerInput = z.infer<typeof RegisterReadingPartnerSchema>;

export const DispatchStudySchema = z.object({
  partner_party_id: z.string().uuid('Reading partner UUID is required'),
  tat_committed_hours: z.number().positive().default(4),
  fee: z.number().nonnegative().optional(),
  notes: z.string().optional(),
});
export type DispatchStudyInput = z.infer<typeof DispatchStudySchema>;

export const ReceivePartnerReportSchema = z.object({
  partner_radiologist_name: z.string().min(2, 'Partner radiologist name is required'),
  partner_registration_no: z.string().min(2, 'Partner radiologist medical registration number is required'),
  registration_expiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD format required').optional(),
  findings: z.string().min(5, 'Findings text is required'),
  impression: z.string().min(3, 'Impression text is required'),
  recommendations: z.string().optional(),
  technique: z.string().optional(),
  is_critical: z.boolean().default(false),
  critical_findings: z.array(z.string()).default([]),
  report_file: z.record(z.string(), z.any()).optional(),
});
export type ReceivePartnerReportInput = z.infer<typeof ReceivePartnerReportSchema>;
