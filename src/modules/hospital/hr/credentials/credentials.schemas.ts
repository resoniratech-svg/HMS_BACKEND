import { z } from 'zod';

export const ListCredentialsQuerySchema = z.object({
  status: z.enum(['all', 'valid', 'expiring30', 'expiring7', 'expired', 'unverified']).default('all'),
  type: z.string().optional(),
  department: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const AddCredentialSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      regNo: val.regNo ?? val.reg_no,
      expiryDate: val.expiryDate ?? val.expiry_date,
      issueDate: val.issueDate ?? val.issue_date,
      certificateUrl: val.certificateUrl ?? val.certificate_url,
    };
  }
  return val;
}, z.object({
  type: z.string().min(1, 'Credential type is required (e.g. medical_council, nursing_council, bls, acls)'),
  regNo: z.string().min(1, 'Registration or license number is required'),
  council: z.string().min(1, 'Council or issuing body is required'),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'issueDate must be YYYY-MM-DD').optional(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expiryDate must be YYYY-MM-DD'),
  certificateUrl: z.string().optional(),
  notes: z.string().optional(),
}));

export const UpdateCredentialSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      regNo: val.regNo ?? val.reg_no,
      expiryDate: val.expiryDate ?? val.expiry_date,
      issueDate: val.issueDate ?? val.issue_date,
      certificateUrl: val.certificateUrl ?? val.certificate_url,
    };
  }
  return val;
}, z.object({
  type: z.string().optional(),
  regNo: z.string().optional(),
  council: z.string().optional(),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  certificateUrl: z.string().optional(),
  notes: z.string().optional(),
}));

export const VerifyCredentialSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      verified: val.verified ?? true,
      notes: val.notes ?? val.remarks,
    };
  }
  return val;
}, z.object({
  verified: z.boolean().default(true),
  notes: z.string().optional(),
}));

export const AddTrainingSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      completedAt: val.completedAt ?? val.completed_at,
      validTill: val.validTill ?? val.valid_till ?? val.validUntil ?? val.valid_until,
      certificateUrl: val.certificateUrl ?? val.certificate_url,
    };
  }
  return val;
}, z.object({
  name: z.string().min(1, 'Training name is required (e.g. BLS, ACLS, Fire Safety, Infection Control)'),
  completedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'completedAt must be YYYY-MM-DD'),
  validTill: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'validTill must be YYYY-MM-DD'),
  certificateUrl: z.string().optional(),
  trainer: z.string().optional(),
  score: z.union([z.number(), z.string()]).optional(),
  notes: z.string().optional(),
}));

export const TrainingsDueQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
  name: z.string().optional(),
  department: z.string().uuid().optional(),
  status: z.enum(['all', 'due_soon', 'overdue']).default('all'),
});
