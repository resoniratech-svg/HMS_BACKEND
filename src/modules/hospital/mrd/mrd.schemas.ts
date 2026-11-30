import { z } from 'zod';

export const MRD_ENTRY_TYPES = [
  'file_check',
  'certificate',
  'birth',
  'death',
  'mlc',
  'record_request',
  'scan',
] as const;

export const CreateMrdEntrySchema = z.object({
  entryType: z.enum(MRD_ENTRY_TYPES),
  patientId: z.string().uuid().optional().nullable(),
  admissionId: z.string().uuid().optional().nullable(),
  restricted: z.boolean().default(false),
  branchId: z.string().uuid().optional().nullable(),
  data: z.record(z.string(), z.unknown()).default({}),
  attachments: z.array(z.record(z.string(), z.unknown())).default([]),
  status: z
    .enum(['open', 'incomplete', 'complete', 'closed', 'issued', 'released', 'rejected'])
    .default('open'),
  legalHold: z.boolean().default(false),
});

export const UpdateMrdEntrySchema = z.object({
  data: z.record(z.string(), z.unknown()).optional(),
  status: z
    .enum(['open', 'incomplete', 'complete', 'closed', 'issued', 'released', 'rejected'])
    .optional(),
  restricted: z.boolean().optional(),
  legalHold: z.boolean().optional(),
});

export const OpenRestrictedMrdSchema = z.object({
  reason: z.string().trim().min(5, 'Specific legal or clinical justification reason required to access restricted record'),
});

export const CreateDeficiencySchema = z.object({
  description: z.string().trim().min(3),
  assignedUserId: z.string().uuid().optional().nullable(),
  assignedRoleCode: z.string().trim().optional().nullable(),
  dueAt: z.string().datetime().optional().nullable(),
  missingItems: z.array(z.string()).default([]),
});

export const UploadMrdDocumentSchema = z.object({
  name: z.string().trim().min(1),
  url: z.string().trim().min(1),
  documentType: z.string().trim().optional(),
});

export const IssueCertificateSchema = z.object({
  kind: z.enum(['medical', 'fitness', 'injury_mlc', 'mccd']),
  patientName: z.string().trim().min(2).max(120),
  patientId: z.string().uuid().optional().nullable(),
  issuedTo: z.string().trim().min(2).max(120),
  details: z.record(z.string(), z.unknown()).default({}),
});

export const RecordRequestSchema = z.object({
  requestedByType: z.enum(['patient', 'insurer', 'court', 'police', 'advocate']),
  requesterName: z.string().trim().min(2).max(120),
  patientName: z.string().trim().min(2).max(120),
  patientId: z.string().uuid().optional().nullable(),
  purpose: z.string().trim().min(3),
  details: z.record(z.string(), z.unknown()).default({}),
});

export const ReleaseRecordSchema = z.object({
  releasedTo: z.string().trim().min(2).max(120),
  approvalNote: z.string().trim().optional(),
  copiesCount: z.number().int().min(1).default(1),
});

export const QueryMrdSchema = z.object({
  type: z.enum([...MRD_ENTRY_TYPES, 'all']).default('all'),
  status: z.enum(['open', 'incomplete', 'complete', 'closed', 'issued', 'released', 'rejected', 'all']).default('all'),
  restricted: z.enum(['true', 'false', 'all']).default('all'),
  patientId: z.string().uuid().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
