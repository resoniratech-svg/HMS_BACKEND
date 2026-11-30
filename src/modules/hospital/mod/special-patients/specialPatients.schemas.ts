import { z } from 'zod';

// =================== MLC SCHEMAS ===================

export const listMlcQuerySchema = z.object({
  status: z.enum(['active', 'discharged', 'all']).default('active').optional(),
  search: z.string().optional(),
  page: z.coerce.number().min(1).default(1).optional(),
  limit: z.coerce.number().min(1).max(100).default(20).optional(),
});

export type ListMlcQuery = z.infer<typeof listMlcQuerySchema>;

export const updatePoliceIntimationSchema = z.object({
  policeStation: z.string().min(2, 'Police station is required').max(150),
  officer: z.string().min(2, 'Officer name is required').max(150),
  officerPhone: z.string().max(30).optional(),
  intimationAt: z.string().datetime().optional(),
  intimationMode: z.enum(['memo', 'phone', 'email', 'in_person']).default('memo'),
  reference: z.string().max(100).optional(),
  copyFile: z.string().max(500).optional(),
});

export type UpdatePoliceIntimationInput = z.infer<typeof updatePoliceIntimationSchema>;

export const recordPoliceVisitSchema = z.object({
  officer: z.string().min(2, 'Officer name required').max(150),
  station: z.string().max(150).optional(),
  purpose: z.string().min(3, 'Purpose must be at least 3 characters long').max(500),
  at: z.string().datetime().optional(),
  notes: z.string().max(1000).optional(),
});

export type RecordPoliceVisitInput = z.infer<typeof recordPoliceVisitSchema>;

export const updateMlcStatusSchema = z.object({
  belongingsRegisterStatus: z.enum(['not_recorded', 'in_safe', 'handed_to_police', 'handed_to_attendant']).optional(),
  injuryCertificateStatus: z.enum(['pending', 'drafted', 'issued_to_police', 'not_applicable']).optional(),
  notes: z.string().max(500).optional(),
});

export type UpdateMlcStatusInput = z.infer<typeof updateMlcStatusSchema>;

// =================== VIP SCHEMAS ===================

export const listVipQuerySchema = z.object({
  page: z.coerce.number().min(1).default(1).optional(),
  limit: z.coerce.number().min(1).max(100).default(20).optional(),
});

export type ListVipQuery = z.infer<typeof listVipQuerySchema>;

export const addVipNoteSchema = z.object({
  note: z.string().min(3, 'Note must be at least 3 characters').max(1000),
  securityLevel: z.enum(['standard', 'heightened', 'discreet']).default('standard'),
});

export type AddVipNoteInput = z.infer<typeof addVipNoteSchema>;

// =================== DEATHS SCHEMAS ===================

export const listDeathsQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().min(1).default(1).optional(),
  limit: z.coerce.number().min(1).max(100).default(20).optional(),
});

export type ListDeathsQuery = z.infer<typeof listDeathsQuerySchema>;

export const updateDeathChecklistSchema = z.object({
  bodySentToMortuaryAt: z.string().datetime().optional(),
  deathSlipIssued: z.boolean().optional(),
  bodyReleasedTo: z.string().max(150).optional(),
  relationship: z.string().max(80).optional(),
  idVerified: z.boolean().optional(),
  releasedAt: z.string().datetime().optional(),
  mlcClearanceObtained: z.boolean().optional(),
  policeNocReference: z.string().max(100).optional(),
  notes: z.string().max(1000).optional(),
});

export type UpdateDeathChecklistInput = z.infer<typeof updateDeathChecklistSchema>;

// =================== LAMA / ABSCONDED SCHEMAS ===================

export const listAbscondedQuerySchema = z.object({
  type: z.enum(['lama', 'absconded', 'all']).default('all').optional(),
  page: z.coerce.number().min(1).default(1).optional(),
  limit: z.coerce.number().min(1).max(100).default(20).optional(),
});

export type ListAbscondedQuery = z.infer<typeof listAbscondedQuerySchema>;

export const recordAbscondedPoliceIntimationSchema = z.object({
  policeInformedAt: z.string().datetime().optional(),
  reference: z.string().min(2, 'Police reference/diary number required').max(100),
  officer: z.string().max(150).optional(),
  station: z.string().max(150).optional(),
  notes: z.string().max(1000).optional(),
});

export type RecordAbscondedPoliceIntimationInput = z.infer<typeof recordAbscondedPoliceIntimationSchema>;
