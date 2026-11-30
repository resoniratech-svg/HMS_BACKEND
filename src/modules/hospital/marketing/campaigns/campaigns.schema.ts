import { z } from 'zod';

export const campaignPurposeEnum = z.enum([
  'awareness',
  'camp_invite',
  'new_service',
  'package_offer',
  'greetings',
  'camp_followup',
]);

export const campaignChannelEnum = z.enum(['sms', 'whatsapp', 'email']);

export const campaignStatusEnum = z.enum([
  'draft',
  'pending_approval',
  'approved',
  'scheduled',
  'sending',
  'sent',
  'cancelled',
]);

export const audienceFiltersSchema = z.object({
  city: z.array(z.string()).optional(),
  village: z.array(z.string()).optional(),
  ageFrom: z.number().int().min(0).max(120).optional(),
  ageTo: z.number().int().min(0).max(120).optional(),
  gender: z.enum(['all', 'male', 'female', 'other']).optional().default('all'),
  lastVisitFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  lastVisitTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  payerType: z.array(z.string()).optional(),
  referralSource: z.array(z.string()).optional(),
  campId: z.string().uuid().optional(),
});

export const audienceSchema = z.object({
  kind: z.enum(['patients', 'camp_participants', 'leads']),
  filters: audienceFiltersSchema,
});

export const baseCampaignSchema = z
  .object({
    name: z.string().min(3).max(150),
    purpose: campaignPurposeEnum.optional().default('awareness'),
    channel: campaignChannelEnum,
    templateId: z.string().min(1),
    audience: audienceSchema.optional(),
    targetCriteria: z.any().optional().nullable(),
    scheduledAt: z.string().datetime().optional().nullable(),
  })
  .passthrough();

function preprocessCampaignPayload(val: any) {
  if (val && typeof val === 'object') {
    const purpose = val.purpose ?? 'awareness';
    let audience = val.audience;
    if (!audience && val.targetCriteria) {
      const tc = val.targetCriteria;
      audience = {
        kind: 'patients',
        filters: {
          city: tc.city ? (Array.isArray(tc.city) ? tc.city : [tc.city]) : undefined,
          village: tc.village ? (Array.isArray(tc.village) ? tc.village : [tc.village]) : undefined,
          ageFrom: tc.ageMin ?? tc.ageFrom,
          ageTo: tc.ageMax ?? tc.ageTo,
          gender: tc.gender ?? 'all',
        },
      };
    } else if (!audience) {
      audience = {
        kind: 'patients',
        filters: {},
      };
    }
    return {
      ...val,
      purpose,
      audience,
    };
  }
  return val;
}

export const createCampaignSchema = z.preprocess(preprocessCampaignPayload, baseCampaignSchema);

export const updateCampaignSchema = z.preprocess(preprocessCampaignPayload, baseCampaignSchema.partial());

export const previewAudienceSchema = z.object({
  purpose: campaignPurposeEnum.optional(),
  channel: campaignChannelEnum,
  templateId: z.string().uuid('Template ID must be a valid UUID'),
  audience: audienceSchema,
});

export const approveCampaignSchema = z.object({
  comment: z.string().max(300).optional(),
});

export const sendCampaignSchema = z.object({
  scheduledAt: z.string().datetime().optional().nullable(),
  forceOutsideQuietHours: z.boolean().optional().default(false),
  overrideFrequencyCap: z.boolean().optional(),
  status: z.string().optional(),
  remarks: z.string().optional(),
}).passthrough();

export const listCampaignsQuerySchema = z.object({
  status: campaignStatusEnum.optional(),
  channel: campaignChannelEnum.optional(),
  purpose: campaignPurposeEnum.optional(),
  search: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
