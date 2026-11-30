import { z } from 'zod';

export const pipelineStageEnum = z.enum([
  'lead',
  'meeting_done',
  'proposal_sent',
  'negotiation',
  'agreement_signed',
  'lost',
]);

export const corporateStatusEnum = z.enum([
  'prospect',
  'active',
  'inactive',
  'lost',
]);

export const createCorporateSchema = z.object({
  name: z.string().min(2).max(150),
  contactPerson: z.string().min(2).max(100),
  employeesCount: z.number().int().positive().optional().nullable(),
  interest: z.array(z.string()).optional().default([]),
  ownerUserId: z.string().uuid().optional().nullable(),
  mobile: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  address: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export const updateCorporateSchema = createCorporateSchema.partial().extend({
  stage: pipelineStageEnum.optional(),
  renewalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});

export const recordMeetingSchema = z.object({
  meetingDate: z.string().datetime().optional(),
  attendees: z.string().optional().nullable(),
  discussionNotes: z.string().min(5, 'Discussion notes must be at least 5 characters'),
  nextAction: z.string().optional().nullable(),
  nextActionAt: z.string().datetime().optional().nullable(),
  newStage: pipelineStageEnum.optional(),
});

export const signAgreementSchema = z.preprocess(
  (val: any) => {
    if (val && typeof val === 'object') {
      const agreementDate =
        val.agreementDate ?? val.effectiveFrom ?? new Date().toISOString().slice(0, 10);
      let renewalDate = val.renewalDate;
      if (!renewalDate) {
        const d = new Date(agreementDate);
        d.setFullYear(d.getFullYear() + 1);
        renewalDate = d.toISOString().slice(0, 10);
      }
      return {
        ...val,
        agreementDate,
        renewalDate,
      };
    }
    return val;
  },
  z
    .object({
      agreementDate: z.string().optional().default(() => new Date().toISOString().slice(0, 10)),
      renewalDate: z.string().optional(),
      effectiveFrom: z.string().optional().nullable(),
      agreementDocUrl: z.string().optional().nullable(),
      creditPeriodDays: z.coerce.number().int().nonnegative().optional().default(30),
      creditLimit: z.coerce.number().nonnegative().optional().nullable(),
      discountTiers: z.any().optional().nullable(),
      notes: z.string().optional().nullable(),
    })
    .passthrough()
);

export const listCorporatesQuerySchema = z.object({
  stage: pipelineStageEnum.optional(),
  status: corporateStatusEnum.optional(),
  ownerUserId: z.string().uuid().optional(),
  search: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
