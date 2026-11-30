import { z } from 'zod';

const DEFAULT_DOCTOR_UUID = 'fa73473d-96c6-4f10-a211-e98428e9a701';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const SurgeryTeamMemberSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum([
    'primary_surgeon',
    'assistant_surgeon',
    'anaesthetist',
    'scrub_nurse',
    'circulating_nurse',
  ]),
});

export const CreateSurgeryBookingSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (copy.team) {
      if (!Array.isArray(copy.team) && typeof copy.team === 'object') {
        const arr: any[] = [];
        const rawSurgeon = copy.team.surgeonUserId || copy.team.userId || copy.surgeonUserId;
        const surgeonId = (rawSurgeon && UUID_REGEX.test(rawSurgeon)) ? rawSurgeon : DEFAULT_DOCTOR_UUID;
        arr.push({ userId: surgeonId, role: 'primary_surgeon' });

        if (copy.team.anaesthetistUserId && UUID_REGEX.test(copy.team.anaesthetistUserId)) {
          arr.push({ userId: copy.team.anaesthetistUserId, role: 'anaesthetist' });
        }
        copy.team = arr;
      } else if (Array.isArray(copy.team)) {
        copy.team = copy.team.map((m: any) => {
          if (m && typeof m === 'object') {
            const rawId = m.userId || m.surgeonUserId;
            return {
              ...m,
              userId: (rawId && UUID_REGEX.test(rawId)) ? rawId : DEFAULT_DOCTOR_UUID,
              role: m.role || 'primary_surgeon',
            };
          }
          return m;
        });
      }
    }
    return copy;
  }
  return val;
}, z.object({
  encounterId: z.string().uuid(),
  procedureCode: z.string().min(1).max(40),
  procedureName: z.string().min(1).max(200),
  sideSite: z.string().max(60).optional().nullable(),
  anaesthesiaType: z
    .enum(['ga', 'spinal', 'epidural', 'local', 'sedation', 'none'])
    .optional()
    .nullable(),
  otRoomId: z.string().uuid().optional().nullable(),
  plannedStart: z.string().datetime(),
  plannedMinutes: z.number().int().positive().optional().default(60),
  team: z.array(SurgeryTeamMemberSchema).min(1),
  priority: z.enum(['elective', 'urgent', 'emergency']).optional().default('elective'),
  packagePriceItemId: z.string().uuid().optional().nullable(),
  bloodRequired: z
    .object({
      component: z.string().optional(),
      units: z.number().int().nonnegative().optional(),
      crossmatchRequired: z.boolean().optional(),
    })
    .optional()
    .nullable(),
  implants: z.array(z.any()).optional().default([]),
}));

export const UpdateSurgeryStatusSchema = z.object({
  status: z.enum([
    'scheduled',
    'in_preop',
    'in_ot',
    'in_recovery',
    'completed',
    'cancelled',
    'postponed',
  ]),
  cancelReason: z.string().optional().nullable(),
  actualStart: z.string().datetime().optional().nullable(),
  actualEnd: z.string().datetime().optional().nullable(),
});

export const CreatePacNoteSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.fitness && copy.fitnessDisposition) {
      copy.fitness = copy.fitnessDisposition;
    }
    if (!copy.clinicalNotes) {
      const parts = [];
      if (copy.medicalClearanceNotes) parts.push(copy.medicalClearanceNotes);
      if (copy.npoInstructions) parts.push(`NPO: ${copy.npoInstructions}`);
      if (parts.length > 0) copy.clinicalNotes = parts.join('\n');
    }
    return copy;
  }
  return val;
}, z.object({
  asaGrade: z.enum(['ASA I', 'ASA II', 'ASA III', 'ASA IV', 'ASA V', 'ASA VI', 'ASA E']),
  airwayMallampati: z.enum(['Class I', 'Class II', 'Class III', 'Class IV']).optional(),
  npoStatusHours: z.number().nonnegative().optional(),
  fitness: z.enum(['fit', 'high_risk', 'unfit']),
  preopMedications: z.array(z.string()).optional(),
  investigationsReview: z.string().optional(),
  clinicalNotes: z.string().optional().nullable(),
}));

export const RecordChecklistStepSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.checks && copy.checklistData) {
      copy.checks = copy.checklistData;
    }
    return copy;
  }
  return val;
}, z.object({
  phase: z.enum(['sign_in', 'time_out', 'sign_out']),
  checks: z.record(z.string(), z.any()),
}));

export const CreateOperationNoteSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.procedureDescription && (copy.procedureName || copy.description)) {
      copy.procedureDescription = copy.procedureDescription || copy.procedureName || copy.description;
    }
    if (copy.estimatedBloodLossMl !== undefined && copy.bloodLossMl === undefined) {
      copy.bloodLossMl = Number(copy.estimatedBloodLossMl);
    }
    if (!copy.postopOrders && copy.postopInstructions) {
      copy.postopOrders = copy.postopInstructions;
    }
    if (!copy.implantsUsed && copy.implants && Array.isArray(copy.implants)) {
      copy.implantsUsed = copy.implants;
    }
    return copy;
  }
  return val;
}, z.object({
  preopDiagnosis: z.string().min(1),
  postopDiagnosis: z.string().min(1),
  procedureDescription: z.string().min(1),
  findings: z.string().optional().nullable(),
  bloodLossMl: z.number().nonnegative().optional().nullable(),
  drains: z
    .array(
      z.object({
        location: z.string(),
        type: z.string(),
      }),
    )
    .optional(),
  implantsUsed: z
    .array(
      z.object({
        name: z.string(),
        serialNo: z.string().optional(),
        manufacturer: z.string().optional(),
      }),
    )
    .optional(),
  specimenSent: z.array(z.string()).optional(),
  postopOrders: z.string().optional().nullable(),
  postCharges: z.boolean().optional().default(false),
  surgeonFee: z.number().positive().optional().nullable(),
}));

export const CreateAnaesthesiaRecordSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const copy = { ...val };
    if (!copy.airwayDevice && copy.airwayManagement) {
      copy.airwayDevice = copy.airwayManagement;
    }
    if (copy.pacuAldreteScore !== undefined && copy.aldreteRecoveryScore === undefined) {
      copy.aldreteRecoveryScore = Number(copy.pacuAldreteScore);
    }
    if (!copy.intraopEvents) {
      const parts = [];
      if (copy.inductionAgents) parts.push(`Induction: ${copy.inductionAgents}`);
      if (copy.maintenance) parts.push(`Maintenance: ${copy.maintenance}`);
      if (copy.extubationTime) parts.push(`Extubation: ${copy.extubationTime}`);
      if (parts.length > 0) copy.intraopEvents = parts.join('; ');
    }
    return copy;
  }
  return val;
}, z.object({
  anaesthesiaType: z.enum(['ga', 'spinal', 'epidural', 'local', 'sedation', 'none']),
  airwayDevice: z.string().optional().nullable(),
  agentsAdministered: z
    .array(
      z.object({
        drug: z.string(),
        dose: z.string(),
        time: z.string().optional(),
      }),
    )
    .optional(),
  fluidsGivenMl: z.number().nonnegative().optional().nullable(),
  intraopEvents: z.string().optional().nullable(),
  aldreteRecoveryScore: z.number().int().min(0).max(10).optional().nullable(),
  postopCareInstructions: z.string().optional().nullable(),
}));

export type CreateSurgeryBookingInput = z.input<typeof CreateSurgeryBookingSchema>;
export type UpdateSurgeryStatusInput = z.input<typeof UpdateSurgeryStatusSchema>;
export type CreatePacNoteInput = z.input<typeof CreatePacNoteSchema>;
export type RecordChecklistStepInput = z.input<typeof RecordChecklistStepSchema>;
export type CreateOperationNoteInput = z.input<typeof CreateOperationNoteSchema>;
export type CreateAnaesthesiaRecordInput = z.input<typeof CreateAnaesthesiaRecordSchema>;
