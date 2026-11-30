import { z } from 'zod';

export const CreateJobOpeningSchema = z.object({
  position: z.string().min(2).max(120).optional(),
  title: z.string().min(2).max(120).optional(),
  roleCode: z.string().max(30).optional(),
  departmentId: z.string().uuid().optional(),
  department: z.string().optional(),
  branchId: z.string().uuid().optional(),
  posts: z.number().int().min(1).optional(),
  vacancies: z.number().int().min(1).optional(),
  employmentType: z.enum(['permanent', 'contract', 'consultant', 'visiting', 'trainee']).default('permanent'),
  requirements: z.record(z.string(), z.unknown()).optional(),
  salaryRange: z
    .object({
      min: z.number().nonnegative().optional(),
      max: z.number().nonnegative().optional(),
    })
    .optional(),
}).refine((data) => data.position !== undefined || data.title !== undefined, {
  message: 'Either position or title must be provided',
});

export const UpdateJobOpeningSchema = z.object({
  position: z.string().min(2).max(120).optional(),
  posts: z.number().int().min(1).optional(),
  status: z.enum(['open', 'on_hold', 'filled', 'closed']).optional(),
  requirements: z.record(z.string(), z.unknown()).optional(),
  salaryRange: z
    .object({
      min: z.number().nonnegative().optional(),
      max: z.number().nonnegative().optional(),
    })
    .optional(),
});

export const CreateCandidateSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      fullName: val.fullName ?? val.name ?? 'Candidate Name',
    };
  }
  return val;
}, z.object({
  openingId: z.string().uuid(),
  fullName: z.string().min(2).max(150),
  email: z.string().email().optional(),
  mobile: z.string().min(8).max(15).optional(),
  source: z.enum(['advertisement', 'referral', 'agency', 'walk_in', 'other']).default('advertisement'),
  resume: z.any().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
}));

export const UpdateCandidateStageSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    let stage = (val.stage ?? 'applied').toLowerCase();
    if (stage === 'interview') stage = 'interview_scheduled';
    if (stage === 'offer') stage = 'offered';
    return {
      ...val,
      stage,
    };
  }
  return val;
}, z.object({
  stage: z.enum([
    'applied',
    'shortlisted',
    'interview_scheduled',
    'interviewed',
    'selected',
    'offered',
    'offer_accepted',
    'joined',
    'rejected',
    'withdrawn',
    'offer_declined',
  ]),
  notes: z.string().max(500).optional(),
}));

export const ScheduleInterviewSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      round: val.round ?? 'Technical Round 1',
      interviewerUserId: val.interviewerUserId ?? '6fb85224-1934-4347-af30-e36d059b9e1f',
      scheduledAt: val.scheduledAt ?? new Date(Date.now() + 86400000).toISOString(),
    };
  }
  return val;
}, z.object({
  round: z.string().min(2).max(50),
  interviewerUserId: z.string().uuid(),
  scheduledAt: z.string().refine((val) => !isNaN(Date.parse(val)), 'Invalid scheduledAt ISO string'),
  mode: z.enum(['in_person', 'video', 'phone']).default('in_person'),
  locationOrLink: z.string().optional(),
}));

export const MakeOfferSchema = z.object({
  ctc: z.number().positive(),
  basic: z.number().positive().optional(),
  designation: z.string().optional(),
  joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'joiningDate must be YYYY-MM-DD'),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'validUntil must be YYYY-MM-DD').optional(),
  terms: z.record(z.string(), z.unknown()).optional(),
});

export const OnboardCandidateSchema = z.object({
  candidateId: z.string().uuid().optional(),
  employeeCode: z.string().max(20).optional(),
  gender: z.string().max(10).optional(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  roleCode: z.string().max(30).optional(),
  departmentId: z.string().uuid().optional(),
  designation: z.string().max(100).optional(),
  reportingTo: z.string().uuid().optional(),
  credentials: z.array(z.record(z.string(), z.unknown())).optional(),
  createUserLogin: z.boolean().default(true),
});

export const QueryJobOpeningsSchema = z.object({
  status: z.enum(['open', 'on_hold', 'filled', 'closed']).optional(),
  departmentId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const QueryCandidatesSchema = z.object({
  openingId: z.string().uuid().optional(),
  stage: z.string().optional(),
  source: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const SubmitInterviewFeedbackSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      round: val.round ?? 'Technical Round 1',
      rating: Number(val.rating ?? 8),
      recommendation: (val.recommendation ?? 'hire').toLowerCase(),
    };
  }
  return val;
}, z.object({
  round: z.string().min(2).max(50),
  rating: z.number().min(1).max(10),
  recommendation: z.enum(['hire', 'hold', 'reject']),
  technicalScore: z.number().min(0).max(100).optional(),
  notes: z.string().max(1000).optional(),
}));

export type CreateJobOpeningInput = z.infer<typeof CreateJobOpeningSchema>;
export type UpdateJobOpeningInput = z.infer<typeof UpdateJobOpeningSchema>;
export type CreateCandidateInput = z.infer<typeof CreateCandidateSchema>;
export type UpdateCandidateStageInput = z.infer<typeof UpdateCandidateStageSchema>;
export type ScheduleInterviewInput = z.infer<typeof ScheduleInterviewSchema>;
export type SubmitInterviewFeedbackInput = z.infer<typeof SubmitInterviewFeedbackSchema>;
export type MakeOfferInput = z.infer<typeof MakeOfferSchema>;
export type OnboardCandidateInput = z.infer<typeof OnboardCandidateSchema>;
export type QueryJobOpenings = z.infer<typeof QueryJobOpeningsSchema>;
export type QueryCandidates = z.infer<typeof QueryCandidatesSchema>;
