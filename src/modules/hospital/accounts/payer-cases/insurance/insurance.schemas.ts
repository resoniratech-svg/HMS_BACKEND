import { z } from 'zod';

export const CreateInsuranceCaseSchema = z.object({
  encounterId: z.string().uuid(),
  patientId: z.string().uuid(),
  payerPartyId: z.string().uuid(),
  tpaPartyId: z.string().uuid().optional(),
  policy: z.object({
    policyNo: z.string().trim().min(1, 'Policy number is required'),
    memberId: z.string().trim().min(1, 'Member ID is required'),
    cardId: z.string().trim().optional(),
    sumInsured: z.number().min(0).optional(),
    roomRentCap: z.number().min(0).optional(),
    coPayPercent: z.number().min(0).max(100).optional(),
    proportionateDeduction: z.boolean().default(false),
    exclusions: z.array(z.string()).default([]),
  }),
  estimateAmount: z.number().min(0).optional(),
});

export const ListInsuranceCasesQuerySchema = z.object({
  status: z.string().optional(),
  tpaId: z.string().uuid().optional(),
  payerPartyId: z.string().uuid().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const EligibilityCheckSchema = z.object({
  eligibility: z.enum(['eligible', 'not_eligible']),
  notes: z.string().trim().optional(),
  sumInsuredAvailable: z.number().min(0).optional(),
});

export const PreauthRequestSchema = z.object({
  requestedAmount: z.number().positive('Requested amount must be greater than zero'),
  provisionalDiagnosis: z.string().trim().min(3, 'Provisional diagnosis required'),
  plannedProcedure: z.string().trim().optional(),
  roomCategory: z.string().trim().optional(),
  documents: z.array(z.string()).default([]),
});

export const PreauthDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  approvedAmount: z.number().min(0).optional(),
  authorizationNo: z.string().trim().optional(),
  conditions: z.string().trim().optional(),
  rejectionReason: z.string().trim().optional(),
});

export const EnhancementRequestSchema = z.object({
  requestedAmount: z.number().positive('Enhancement amount must be greater than zero'),
  additionalReason: z.string().trim().min(5, 'Reason for enhancement is required'),
  justification: z.string().trim().optional(),
  currentChargesTotal: z.number().min(0).optional(),
});

export const EnhancementDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  approvedCurrent: z.number().min(0).optional(),
  authorizationNo: z.string().trim().optional(),
  rejectionReason: z.string().trim().optional(),
});

export const PayerQuerySchema = z.object({
  queryText: z.string().trim().min(5, 'Query description is required'),
  deadline: z.string().optional(),
  targetRole: z.enum(['doctor', 'accounts']).default('doctor'),
});

export const QueryResponseSchema = z.object({
  responseText: z.string().trim().min(5, 'Response description is required'),
  supportingDocuments: z.array(z.string()).default([]),
});

export const DischargeApprovalSchema = z.object({
  approvedFinal: z.number().min(0, 'Final approved amount cannot be negative'),
  finalAuthLetterNo: z.string().trim().min(1, 'Final authorization letter / number is required'),
  deductions: z
    .array(
      z.object({
        reason: z.string(),
        amount: z.number(),
      })
    )
    .default([]),
  coPayAmount: z.number().min(0).default(0),
});

export const DispatchClaimSchema = z.object({
  mode: z.enum(['portal', 'courier', 'physical', 'email']),
  portalSubmissionId: z.string().trim().optional(),
  courierName: z.string().trim().optional(),
  consignmentNo: z.string().trim().optional(),
  dispatchDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default(() => new Date().toISOString().slice(0, 10)),
  claimAmount: z.number().positive('Claim amount must be positive'),
});

export const SettlementSchema = z.object({
  settlementDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default(() => new Date().toISOString().slice(0, 10)),
  claimedAmount: z.number().min(0),
  settledAmount: z.number().min(0),
  tdsDeducted: z.number().min(0).default(0),
  deductions: z
    .array(
      z.object({
        reason: z.string(),
        amount: z.number(),
      })
    )
    .default([]),
  bankAccountCode: z.string().trim().min(1, 'Bank account code is required'),
  paymentRef: z.string().trim().min(1, 'NEFT/RTGS payment reference is required'),
  notes: z.string().trim().optional(),
});

export const PayerWriteOffRequestSchema = z.object({
  reason: z.string().trim().min(5, 'Write-off reason is required'),
  notes: z.string().trim().optional(),
});
