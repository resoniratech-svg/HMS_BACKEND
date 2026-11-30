import { z } from 'zod';

export const PARTNER_TYPES = ['rmp', 'sarpanch', 'clinic', 'pharmacy', 'asha', 'other'] as const;

export const CreatePartnerSchema = z.object({
  name: z.string().min(2).max(150),
  partnerType: z.enum(PARTNER_TYPES),
  qualification: z.string().max(80).optional(),
  registrationNo: z.string().max(60).optional(),
  clinicName: z.string().max(150).optional(),
  village: z.string().max(80).optional(),
  mandal: z.string().max(80).optional(),
  district: z.string().max(80).optional(),
  address: z.string().max(255).optional(),
  geo: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
  mobile: z.string().regex(/^\d{10}$/, 'Mobile must be 10 digits'),
  altMobile: z.string().regex(/^\d{10}$/, 'Alt mobile must be 10 digits').optional(),
  email: z.string().email().optional(),
  assignedExecutiveUserId: z.string().uuid().optional(),
  documents: z.array(z.string()).optional(),
  payment: z
    .object({
      bankAccount: z.string().optional(),
      ifsc: z.string().optional(),
      upi: z.string().optional(),
      pan: z.string().optional(),
    })
    .optional(),
});

export const UpdatePartnerSchema = z.object({
  name: z.string().min(2).max(150).optional(),
  partnerType: z.enum(PARTNER_TYPES).optional(),
  qualification: z.string().max(80).optional().nullable(),
  registrationNo: z.string().max(60).optional().nullable(),
  clinicName: z.string().max(150).optional().nullable(),
  village: z.string().max(80).optional().nullable(),
  mandal: z.string().max(80).optional().nullable(),
  district: z.string().max(80).optional().nullable(),
  address: z.string().max(255).optional().nullable(),
  geo: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional()
    .nullable(),
  mobile: z.string().regex(/^\d{10}$/, 'Mobile must be 10 digits').optional(),
  altMobile: z.string().regex(/^\d{10}$/, 'Alt mobile must be 10 digits').optional().nullable(),
  email: z.string().email().optional().nullable(),
  assignedExecutiveUserId: z.string().uuid().optional().nullable(),
  documents: z.array(z.string()).optional(),
});

export const UpdatePartnerPaymentSchema = z.object({
  bankAccount: z.string().min(5).max(30).optional(),
  ifsc: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC code').optional(),
  upi: z.string().includes('@').optional(),
  pan: z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, 'Invalid PAN number').optional(),
}).refine((data) => data.bankAccount || data.upi || data.pan, {
  message: 'At least one payment detail (bankAccount, upi, or pan) must be provided',
});

export const AssignExecutiveSchema = z.object({
  assignedExecutiveUserId: z.string().uuid(),
});

export const ListPartnersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  partnerType: z.string().optional(),
  status: z.enum(['active', 'inactive']).optional(),
  assignedExecutiveUserId: z.string().uuid().optional(),
  search: z.string().optional(),
  village: z.string().optional(),
  district: z.string().optional(),
  inactiveOnly: z.coerce.boolean().optional(),
});

export type CreatePartnerInput = z.infer<typeof CreatePartnerSchema>;
export type UpdatePartnerInput = z.infer<typeof UpdatePartnerSchema>;
export type UpdatePartnerPaymentInput = z.infer<typeof UpdatePartnerPaymentSchema>;
export type AssignExecutiveInput = z.infer<typeof AssignExecutiveSchema>;
export type ListPartnersQuery = z.infer<typeof ListPartnersQuerySchema>;
