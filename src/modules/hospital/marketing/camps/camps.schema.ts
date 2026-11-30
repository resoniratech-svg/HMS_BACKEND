import { z } from 'zod';

export const campTypeEnum = z.enum([
  'general',
  'eye',
  'diabetes_bp',
  'gynaecology',
  'paediatric',
  'orthopaedic',
  'specialist',
]);

export const campStatusEnum = z.enum([
  'planned',
  'approved',
  'done',
  'cancelled',
  'active',
  'all',
]);

export const createCampSchema = z.object({
  name: z.string().min(2).max(150),
  campType: campTypeEnum.optional().default('general'),
  campDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  venue: z.union([
    z.object({
      village: z.string().min(1).max(80),
      mandal: z.string().max(80).optional().nullable(),
      district: z.string().max(80).optional().nullable(),
      address: z.string().optional().nullable(),
      geo: z
        .object({
          lat: z.number().min(-90).max(90),
          lng: z.number().min(-180).max(180),
        })
        .optional()
        .nullable(),
    }),
    z.string().transform((val) => ({
      village: val.split(',')[0].trim() || 'General',
      address: val,
    })),
  ]),
  organisedWith: z
    .object({
      partnerId: z.string().uuid().optional().nullable(),
      partnerName: z.string().optional().nullable(),
      organisationName: z.string().optional().nullable(),
      contactPerson: z.string().optional().nullable(),
      mobile: z.string().optional().nullable(),
    })
    .optional()
    .nullable(),
  team: z
    .array(
      z.object({
        userId: z.string().uuid().optional().nullable(),
        name: z.string().min(1),
        role: z.string().min(1),
      })
    )
    .optional()
    .default([]),
  services: z.array(z.string()).optional().default([]),
  targetParticipants: z.number().int().positive().optional().nullable(),
  targetAudience: z.number().optional().nullable(),
  budget: z.number().nonnegative().optional().nullable(),
  estimatedBudget: z.number().optional().nullable(),
});

export const updateCampSchema = createCampSchema.partial();

export const approveCampSchema = z.preprocess(
  (val: any) => {
    if (val && typeof val === 'object') {
      let action = val.action;
      if (!action && val.decision) {
        action = val.decision === 'approved' ? 'approve' : 'reject';
      }
      return {
        action: action || 'approve',
        notes: val.notes || val.comment || null,
        ...val,
      };
    }
    return val;
  },
  z.object({
    action: z.enum(['approve', 'reject']).default('approve'),
    notes: z.string().optional().nullable(),
  }).passthrough()
);

export const completeCampSchema = z.object({
  report: z
    .object({
      summary: z.string().optional().nullable(),
      participantsScreened: z.number().int().nonnegative().optional().nullable(),
      referralsCount: z.number().int().nonnegative().optional().nullable(),
      notes: z.string().optional().nullable(),
    })
    .optional()
    .default({}),
});

export const cancelCampSchema = z.object({
  reason: z.string().min(1, 'Cancellation reason is required'),
});

export const registerParticipantSchema = z.object({
  name: z.string().min(2).max(100),
  mobile: z.string().min(8).max(15),
  age: z.number().int().min(0).max(120).optional().nullable(),
  gender: z.enum(['male', 'female', 'other']).optional().nullable(),
  screeningData: z.record(z.string(), z.any()).optional().default({}),
  referredForHospital: z.boolean().optional().default(false),
  specialtyRecommended: z.string().optional().nullable(),
});

export const campExpenseItemSchema = z.object({
  category: z.string().min(1),
  description: z.string().optional().nullable().default(''),
  amount: z.coerce.number().positive(),
  receiptUrl: z.string().optional().nullable(),
});

export const createCampExpenseSchema = z.preprocess(
  (val: any) => {
    if (val && typeof val === 'object' && !val.items && (val.category || val.amount)) {
      return {
        items: [
          {
            category: val.category || 'general',
            description: val.remarks || val.description || val.vendor || val.category || 'Expense',
            amount: val.amount,
            receiptUrl: val.receiptUrl || null,
          },
        ],
        payeeName: val.vendor || val.payeeName || null,
        notes: val.remarks || val.notes || null,
      };
    }
    return val;
  },
  z.object({
    items: z.array(campExpenseItemSchema).min(1),
    payeeName: z.string().optional().nullable(),
    notes: z.string().optional().nullable(),
  })
);

export const listCampsQuerySchema = z.object({
  status: campStatusEnum.optional(),
  campType: campTypeEnum.optional(),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).optional(),
});
