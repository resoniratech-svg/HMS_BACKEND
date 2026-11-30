import { z } from 'zod';

export const PatientTitleEnum = z.enum(['Mr', 'Mrs', 'Ms', 'Master', 'Baby', 'Dr']);
export const GenderEnum = z.enum(['male', 'female', 'other', 'unknown']);
export const BloodGroupEnum = z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']);
export const PayerTypeEnum = z.enum(['cash', 'corporate', 'insurance', 'aarogyasri']);

export const SearchPatientsQuerySchema = z.object({
  q: z.string().trim().optional(),
  mobile: z.string().trim().optional(),
  patientNo: z.string().trim().optional(),
  abha: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const DuplicateCheckSchema = z.object({
  fullName: z.string().trim().min(2, 'Name must be at least 2 characters'),
  mobile: z.string().trim().optional().nullable(),
  dob: z.string().optional().nullable(),
  age: z.number().int().min(0).max(130).optional().nullable(),
});

export const QuickRegistrationSchema = z.object({
  title: PatientTitleEnum,
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(150),
  gender: GenderEnum,
  age: z.number().int().min(0).max(130).optional().nullable(),
  ageUnit: z.enum(['years', 'months', 'days']).default('years'),
  dob: z
    .string()
    .optional()
    .nullable()
    .refine((val) => !val || new Date(val) <= new Date(), {
      message: 'Date of birth cannot be in the future',
    }),
  mobile: z.string().trim().min(10, 'Mobile must be at least 10 digits').max(15).optional().nullable(),
  city: z.string().trim().min(2, 'City is required').max(80),
  payerType: PayerTypeEnum.default('cash'),
  payer: z.record(z.string(), z.any()).optional().default({ type: 'cash' }),
  referral: z.object({
    type: z.enum(['self', 'employee', 'patient', 'partner', 'outside_doctor']).default('self'),
    ref_id: z.string().optional().nullable(),
    name: z.string().optional().nullable(),
    code: z.string().optional().nullable(),
    clinic: z.string().optional().nullable(),
  }).optional().default({ type: 'self' }),
});

export const FullRegistrationSchema = QuickRegistrationSchema.extend({
  email: z.string().trim().email('Invalid email address').optional().nullable(),
  altMobile: z.string().trim().min(10).max(15).optional().nullable(),
  address: z.object({
    line1: z.string().optional(),
    line2: z.string().optional(),
    district: z.string().optional(),
    state: z.string().optional(),
    pincode: z.string().optional(),
    country: z.string().default('India'),
  }).default({ country: 'India' }),
  idProof: z.object({
    type: z.enum(['aadhaar', 'pan', 'passport', 'voter_id', 'driving_licence', 'other']).optional(),
    number: z.string().optional(),
  }).default({}),
  abhaNumber: z.string().trim().max(20).optional().nullable(),
  guardian: z.object({
    name: z.string().optional(),
    relation: z.string().optional(),
    mobile: z.string().optional(),
  }).default({}),
  bloodGroup: BloodGroupEnum.optional().nullable(),
  profile: z.object({
    occupation: z.string().optional(),
    maritalStatus: z.enum(['single', 'married', 'widowed', 'divorced']).optional(),
    language: z.string().optional(),
    photoUrl: z.string().optional().nullable(),
    knownAllergiesText: z.string().optional(),
    existingConditionsText: z.string().optional(),
  }).default({}),
  consents: z.array(
    z.object({
      kind: z.enum(['data_sharing', 'marketing']),
      given: z.boolean(),
      at: z.string().optional(),
      by: z.string().optional(),
    })
  ).default([]),
  flags: z.array(z.string()).default([]),
  documents: z.array(
    z.object({
      id: z.string().optional(),
      type: z.string(),
      name: z.string(),
      url: z.string(),
    })
  ).default([]),
});

export const UnknownPatientSchema = z.object({
  gender: z.enum(['male', 'female', 'other', 'unknown']),
  approxAge: z.number().int().min(0).max(120).default(35),
  broughtBy: z.string().trim().optional(),
  city: z.string().trim().default('Unknown'),
  notes: z.string().optional(),
});

export const NewbornRegistrationSchema = z.object({
  motherPatientId: z.string().uuid('Valid mother patient ID required'),
  gender: z.enum(['male', 'female', 'other']),
  timeOfBirth: z.string().optional(),
  birthWeightKg: z.number().positive().max(10).optional(),
  notes: z.string().optional(),
});

export const MergePatientsSchema = z.object({
  primaryId: z.string().uuid('Primary patient ID must be a valid UUID'),
  duplicateId: z.string().uuid('Duplicate patient ID must be a valid UUID'),
  reason: z.string().trim().min(5, 'Merge reason must be at least 5 characters'),
});

export const AddDocumentSchema = z.object({
  type: z.string().min(2),
  name: z.string().min(2),
  url: z.string().min(5),
});

export const SearchReferralSourcesSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      q: val.q ?? val.search ?? '',
    };
  }
  return val;
}, z.object({
  type: z.enum(['employee', 'patient', 'partner', 'doctor']),
  q: z.string().trim().default(''),
  search: z.string().optional(),
}));
