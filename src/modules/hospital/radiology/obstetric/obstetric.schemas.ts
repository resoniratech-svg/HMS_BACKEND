import { z } from 'zod';

export const DraftFormFSchema = z.object({
  study_id: z.string().uuid().optional(),
  studyId: z.string().uuid().optional(),
  spouse_name: z.string().min(1, 'Husband or father name is required under PC-PNDT Section A'),
  address: z.string().min(5, 'Full residential address is required under PC-PNDT Section A'),
  mobile: z.string().min(10, 'Valid patient mobile number is required'),
  gravida: z.number().int().min(1, 'Gravida must be at least 1'),
  para: z.number().int().nonnegative().optional().default(0),
  living_children: z.array(
    z.object({
      sex: z.enum(['male', 'female']),
      age: z.number().int().nonnegative(),
    })
  ).default([]),
  lmp: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD format required').optional(),
  gestational_age_weeks: z.number().min(1).max(45, 'Gestational age weeks must be between 1 and 45'),
  gestational_age_days: z.number().int().min(0).max(6).optional(),
  indication: z.string().min(3, 'Statutory clinical indication for ultrasound scan is required'),
  indication_code: z.string().optional(),
  invasive_procedure: z.enum(['none', 'amniocentesis', 'cvs', 'cordocentesis', 'other']).default('none'),
  referring_doctor_name: z.string().optional(),
  referring_doctor_address: z.string().optional(),
});
export type DraftFormFInput = z.infer<typeof DraftFormFSchema>;

export const PatientDeclarationSchema = z.object({
  consent_text: z.string().min(10, 'Statutory declaration text is required'),
  signature_type: z.enum(['digital', 'thumb_impression', 'scanned_form']).default('digital'),
  signature_data: z.string().optional(),
  witness_name: z.string().optional(),
});
export type PatientDeclarationInput = z.infer<typeof PatientDeclarationSchema>;

export const DoctorDeclarationSchema = z.object({
  declaration_text: z.string().min(10, 'Statutory doctor declaration text is required'),
  registration_no: z.string().min(1, 'Medical Council registration number is required'),
});
export type DoctorDeclarationInput = z.infer<typeof DoctorDeclarationSchema>;

export const PcpndtRegisterQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'YYYY-MM format required (e.g. 2026-11)'),
  machine: z.string().optional(),
  format: z.enum(['json', 'csv', 'pdf']).default('json'),
});
export type PcpndtRegisterQuery = z.infer<typeof PcpndtRegisterQuerySchema>;
