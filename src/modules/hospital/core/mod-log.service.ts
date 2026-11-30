import { prisma } from '../../../db/prisma';
import { invalidateDashboardCache } from '../mod/dashboard/dashboard.service';

export type ModLogEntryType =
  | 'escalation'
  | 'approval'
  | 'staffing'
  | 'bed_action'
  | 'discharge_push'
  | 'complaint'
  | 'incident'
  | 'code'
  | 'emergency_mode'
  | 'diversion'
  | 'special_patient'
  | 'police_mlc'
  | 'media'
  | 'security'
  | 'round'
  | 'call'
  | 'note'
  | 'handover';

export interface WriteModLogInput {
  hospitalId: string;
  branchId?: string | null;
  modShiftId?: string | null;
  entryType: ModLogEntryType;
  area?: string | null;
  locationId?: string | null;
  patientId?: string | null;
  encounterId?: string | null;
  linkedType?: string | null; // 'alert' | 'approval' | 'incident' | 'duty_roster' | 'task' | 'encounter' | 'handover'
  linkedId?: string | null;
  title: string;
  description?: string | null;
  outcome?: string | null;
  details?: Record<string, any>;
  startedAt?: Date;
  endedAt?: Date | null;
  status?: 'active' | 'done';
  createdBy: string;
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type Db = typeof prisma | Tx;

/**
 * Writes an immutable operational entry into mod_log_entries.
 * MUST be executed within the same database transaction as the business operation.
 */
export async function writeModLog(input: WriteModLogInput, db: Db = prisma) {
  const isLongRunning = ['code', 'diversion', 'emergency_mode'].includes(input.entryType);
  const status = input.status || (isLongRunning ? 'active' : 'done');
  const startedAt = input.startedAt || new Date();
  const endedAt = status === 'done' && isLongRunning ? (input.endedAt || new Date()) : (input.endedAt ?? null);

  const entry = await db.modLogEntry.create({
    data: {
      hospitalId: input.hospitalId,
      branchId: input.branchId ?? null,
      modShiftId: input.modShiftId ?? null,
      entryType: input.entryType,
      area: input.area ?? null,
      locationId: input.locationId ?? null,
      patientId: input.patientId ?? null,
      encounterId: input.encounterId ?? null,
      linkedType: input.linkedType ?? null,
      linkedId: input.linkedId ? String(input.linkedId) : null,
      title: input.title,
      description: input.description ?? null,
      outcome: input.outcome ?? null,
      details: input.details ?? {},
      startedAt,
      endedAt,
      status,
      createdBy: input.createdBy,
    },
  });

  try {
    invalidateDashboardCache(input.hospitalId);
  } catch {}

  return entry;
}

/**
 * Updates an active long-running log entry (code, diversion, emergency_mode)
 * setting ended_at, status='done', outcome, and debrief details.
 */
export async function endActiveModLog(
  hospitalId: string,
  entryId: string | bigint | number,
  input: {
    outcome: string;
    details?: Record<string, any>;
    endedAt?: Date;
  },
  db: Db = prisma,
) {
  const id = typeof entryId === 'bigint' ? entryId : BigInt(entryId);

  const existing = await db.modLogEntry.findFirst({
    where: { id, hospitalId },
  });

  if (!existing) {
    throw Object.assign(new Error('Active log entry not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (existing.status !== 'active') {
    throw Object.assign(new Error('Log entry is already marked done'), { status: 400, code: 'ALREADY_COMPLETED' });
  }

  const existingDetails = (existing.details as any) || {};
  const mergedDetails = { ...existingDetails, ...(input.details || {}) };
  const endedAt = input.endedAt || new Date();

  const updated = await db.modLogEntry.update({
    where: { id },
    data: {
      status: 'done',
      endedAt,
      outcome: input.outcome,
      details: mergedDetails,
    },
  });

  try {
    invalidateDashboardCache(hospitalId);
  } catch {}

  return updated;
}
