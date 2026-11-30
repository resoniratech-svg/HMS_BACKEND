import { z } from 'zod';

export const ListReferralsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  referralType: z.enum(['partner', 'camp', 'lead', 'campaign', 'employee', 'all']).optional(),
  refId: z.string().uuid().optional(),
  partnerCode: z.string().optional(),
  campId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
  startDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  endDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  visitType: z.enum(['opd', 'ipd']).optional(),
  admitted: z.coerce.boolean().optional(),
  surgeryDone: z.coerce.boolean().optional(),
});

export const ReferralFunnelQuerySchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  partnerId: z.string().uuid().optional(),
  partnerType: z.string().optional(),
});

export const UnmatchedReferralsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  days: z.coerce.number().int().min(1).max(90).default(30),
});

export const LinkReferralRequestSchema = z.object({
  proposedType: z.enum(['partner', 'camp', 'lead', 'campaign', 'employee']),
  proposedRefId: z.string().uuid(),
  proposedCode: z.string().optional(),
  proposedName: z.string().optional(),
  reason: z.string().min(3).max(500),
});

export const MatchReferralSchema = z.object({
  patientId: z.string().optional(),
  encounterId: z.string().optional(),
  partnerId: z.string().optional(),
  referralCode: z.string().optional(),
  patientMobile: z.string().optional(),
  campSlipQr: z.string().optional(),
  campaignId: z.string().optional(),
});

export const ReferralCorrectionSchema = z.object({
  encounterId: z.string(),
  correctPartnerId: z.string(),
  reason: z.string().optional(),
});

export type ListReferralsQuery = z.infer<typeof ListReferralsQuerySchema>;
export type ReferralFunnelQuery = z.infer<typeof ReferralFunnelQuerySchema>;
export type UnmatchedReferralsQuery = z.infer<typeof UnmatchedReferralsQuerySchema>;
export type LinkReferralRequestInput = z.infer<typeof LinkReferralRequestSchema>;
export type MatchReferralInput = z.infer<typeof MatchReferralSchema>;
export type ReferralCorrectionInput = z.infer<typeof ReferralCorrectionSchema>;
