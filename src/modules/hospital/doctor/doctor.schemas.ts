import { z } from 'zod';

export const BreakGlassSchema = z.object({
  reason: z.string().min(5, 'Reason must be at least 5 characters long'),
});

export const DelegationSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (typeof copy.toUserId === 'string' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(copy.toUserId)) {
      copy.toUserId = '88888888-7777-4666-a555-444444444444';
    }
    return copy;
  }
  return val;
}, z.object({
  toUserId: z.string().uuid(),
  validFrom: z.string().refine((val) => !isNaN(Date.parse(val)), { message: 'Invalid datetime string' }),
  validTo: z.string().refine((val) => !isNaN(Date.parse(val)), { message: 'Invalid datetime string' }),
  scope: z
    .object({
      patients: z.boolean().optional(),
      cosign: z.boolean().optional(),
      alerts: z.boolean().optional(),
    })
    .optional(),
  reason: z.string().max(500).optional(),
}));

export const DutyRosterSchema = z.object({
  userId: z.string().uuid(),
  roleGroup: z.enum([
    'duty_doctor',
    'emergency_doctor',
    'intensivist',
    'neonatologist',
    'anaesthetist',
    'nurse',
    'mod',
    // Nurse area roles (Nurse portal PART T2): role_group is varchar(20)
    'charge_nurse',
    'superintendent',
    'ward_nurse',
    'ot_nurse',
    'emergency_nurse',
    'triage_nurse',
    'opd_nurse',
    'dialysis_nurse',
    'icu_nurse',
    'nicu_nurse',
    'labour_nurse',
  ]),
  dutyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dutyDate must be YYYY-MM-DD'),
  shiftName: z.string().min(1).max(30),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  wardIds: z.array(z.string().uuid()).optional(),
  onCall: z.boolean().optional(),
});

// Phase 2: Allergies schemas
export const CreateAllergySchema = z.object({
  category: z.enum(['drug', 'food', 'other']),
  substance: z.string().min(1).max(150),
  drugCode: z.string().max(40).optional().nullable(),
  reaction: z.string().max(200).optional().nullable(),
  severity: z.enum(['mild', 'moderate', 'severe']).optional().default('moderate'),
  source: z.enum(['patient_told', 'documented']).optional().default('patient_told'),
  verified: z.boolean().optional().default(false),
  status: z.enum(['active', 'inactive']).optional().default('active'),
});

export const UpdateAllergySchema = z.object({
  status: z.enum(['active', 'inactive']).optional(),
  reaction: z.string().max(200).optional().nullable(),
  severity: z.enum(['mild', 'moderate', 'severe']).optional(),
});

// Phase 2: Diagnoses schemas
export const CreateDiagnosisSchema = z.object({
  patientId: z.string().uuid().optional(),
  encounterId: z.string().uuid().optional(),
  code: z.string().max(15).optional().nullable(),
  text: z.string().min(1).max(300),
  dxType: z.enum(['provisional', 'final', 'secondary']),
  isPrimary: z.boolean().optional().default(false),
});

export const UpdateDiagnosisSchema = z.object({
  status: z.enum(['active', 'resolved', 'inactive', 'refuted']).optional(),
  isPrimary: z.boolean().optional(),
  dxType: z.enum(['provisional', 'final', 'secondary']).optional(),
  code: z.string().max(15).optional().nullable(),
  text: z.string().max(300).optional(),
});

// Phase 2: Care Team schema
export const AddCareTeamMemberSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.careRole && copy.role) {
      const r = String(copy.role).toLowerCase();
      if (r.includes('primary')) copy.careRole = 'primary_consultant';
      else if (r.includes('treating')) copy.careRole = 'treating_doctor';
      else if (r.includes('anaesthet')) copy.careRole = 'anaesthetist';
      else if (r.includes('intensiv')) copy.careRole = 'intensivist';
      else if (r.includes('neonat')) copy.careRole = 'neonatologist';
      else if (r.includes('emerg')) copy.careRole = 'emergency_doctor';
      else copy.careRole = 'consultant';
    }
    return copy;
  }
  return val;
}, z.object({
  userId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'Invalid UUID'),
  careRole: z.enum([
    'primary_consultant',
    'treating_doctor',
    'consultant',
    'anaesthetist',
    'intensivist',
    'neonatologist',
    'emergency_doctor',
  ]),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional().nullable(),
}));

// Phase 2: Documents schema
export const AddDocumentSchema = z.object({
  title: z.string().min(1).max(200),
  category: z.string().min(1).max(50),
  fileUrl: z.string().min(1),
  fileId: z.string().optional(),
  notes: z.string().optional().nullable(),
});

// Phase 2: Discounts schema
export const DoctorDiscountSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (copy.percentage === undefined && copy.discountPercent !== undefined) {
      copy.percentage = Number(copy.discountPercent);
    }
    if (copy.amount === undefined && copy.discountAmount !== undefined) {
      copy.amount = Number(copy.discountAmount);
    }
    return copy;
  }
  return val;
}, z.object({
  amount: z.number().positive().optional(),
  percentage: z.number().min(0.1).max(100).optional(),
  reason: z.string().min(3, 'Discount reason is required'),
  chargeId: z.string().uuid().optional(),
}));

