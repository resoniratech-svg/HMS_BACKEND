import { z } from 'zod';

export const CreateSchemeCaseSchema = z.object({
  encounterId: z.string().uuid(),
  patientId: z.string().uuid(),
  payerPartyId: z.string().uuid(), // Scheme party (Aarogyasri Trust, PM-JAY, etc.)
  tpaPartyId: z.string().uuid().optional(),
  schemeDetails: z.object({
    schemeName: z.string().trim().min(2, 'Scheme name is required'),
    cardNo: z.string().trim().min(1, 'Scheme / Ration / Golden card number is required'),
    beneficiaryId: z.string().trim().min(1, 'Beneficiary ID / URN is required'),
    familyHeadName: z.string().trim().optional(),
    villageOrWard: z.string().trim().optional(),
    district: z.string().trim().optional(),
    state: z.string().trim().default('Andhra Pradesh'),
    biometricVerified: z.boolean().default(false),
  }),
  package: z.object({
    code: z.string().trim().min(1, 'Package code is required'),
    name: z.string().trim().min(2, 'Package name is required'),
    amount: z.number().min(0, 'Package tariff amount is required'),
    priceItemId: z.string().uuid().optional(),
    specialty: z.string().trim().optional(),
    preOpChecklist: z.array(z.string()).default([]),
  }),
  estimateAmount: z.number().min(0).optional(),
});

export const ListSchemeCasesQuerySchema = z.object({
  status: z.string().optional(),
  payerPartyId: z.string().uuid().optional(),
  search: z.string().optional(),
  packageCode: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const SchemePreauthRequestSchema = z.object({
  clinicalSummary: z.string().trim().min(5, 'Clinical summary is required'),
  provisionalDiagnosis: z.string().trim().min(3, 'Provisional diagnosis is required'),
  procedurePlanned: z.string().trim().min(2, 'Procedure name is required'),
  biometricToken: z.string().trim().min(1, 'Biometric token / Iris / Aadhaar authentication string is required'),
  preOpPhotos: z.array(z.string()).default([]),
  diagnosticReports: z.array(z.string()).default([]),
  estimatedStayDays: z.number().int().min(1).default(3),
});

export const SchemePreauthDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  sanctionNo: z.string().trim().optional(),
  approvedAmount: z.number().min(0).optional(),
  validUntil: z.string().optional(),
  rejectionReason: z.string().trim().optional(),
  remarks: z.string().trim().optional(),
});

export const SchemeClinicalDocsSchema = z.object({
  documentType: z.enum(['pre_op_photo', 'post_op_photo', 'ot_notes', 'implant_sticker', 'biometric_token', 'other']),
  url: z.string().trim().min(1, 'Document URL / file path is required'),
  description: z.string().trim().optional(),
  capturedAt: z
    .string()
    .default(() => new Date().toISOString()),
});

export const SchemeDischargeApprovalSchema = z.object({
  approvedFinal: z.number().min(0, 'Final approved package amount must be non-negative'),
  dischargeSanctionNo: z.string().trim().min(1, 'Discharge sanction / preauth extension reference is required'),
  biometricToken: z.string().trim().min(1, 'Patient discharge biometric verification token is required'),
  postOpPhotos: z.array(z.string()).min(1, 'At least one post-op photo is required for scheme discharge'),
  dischargeDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default(() => new Date().toISOString().slice(0, 10)),
  deductions: z
    .array(
      z.object({
        reason: z.string(),
        amount: z.number().min(0),
      })
    )
    .default([]),
});

export const SchemeSettlementSchema = z.object({
  settledAmount: z.number().positive('Settled amount must be greater than zero'),
  settlementDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default(() => new Date().toISOString().slice(0, 10)),
  utrNumber: z.string().trim().min(1, 'Bank UTR / Transaction reference is required'),
  tdsAmount: z.number().min(0).default(0),
  disallowedAmount: z.number().min(0).default(0),
  disallowedReasons: z
    .array(
      z.object({
        reason: z.string(),
        amount: z.number().min(0),
      })
    )
    .default([]),
  bankAccountId: z.string().uuid().optional(),
});

export const SchemeFollowupSchema = z.object({
  followupSequence: z.number().int().min(1).max(5), // 1st follow-up, 2nd follow-up, etc.
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  packageService: z.string().trim().default('Post-operative scheme consultation & package medicine'),
  status: z.enum(['scheduled', 'completed', 'missed', 'cancelled']).default('scheduled'),
  notes: z.string().trim().optional(),
});
