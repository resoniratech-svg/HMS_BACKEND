import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { evaluateNurseAccess } from '../common/nurseAccess';
import { administerDose, markDoseNotGiven, GIVEABLE_ORDER_STATUSES } from '../mar/mar.service';
import { recordVitalsSet } from '../vitals/vitals.service';
import { RecordVitalsSchema, RecordVitalsInput } from '../vitals/vitals.schemas';
import { DowntimeBatchEntryInput, DowntimeEntryInput } from './downtime.schemas';

/**
 * Downtime back-entry (PART T4): paper charting entered after an outage. Every item goes through the normal
 * charting path with downtimeEntry = true, so the same guards apply (order active, identity, high-alert double
 * check, controlled-drug witness, late-dose reason) but no live alerts are raised for past events.
 * Items are recorded independently: one rejected item does not undo the others; the result lists each one.
 */

export interface DowntimeItemResult {
  kind: 'observation' | 'clinical_note' | 'medication';
  index: number;
  ok: boolean;
  id?: string | string[];
  error?: { code: string; message: string };
}

export interface DowntimeEntryResult {
  encounterId: string;
  ok: boolean;
  error?: { code: string; message: string };
  items: DowntimeItemResult[];
}

function httpError(status: number, code: string, message: string) {
  return Object.assign(new Error(message), { status, code });
}

function errorOf(err: unknown): { code: string; message: string } {
  const e = err as { code?: string; message?: string; name?: string };
  if (e?.name === 'NotFoundError' || e?.code === 'P2025') return { code: 'NOT_FOUND', message: 'Record not found' };
  return { code: e?.code ?? 'ERROR', message: e?.message ?? String(err) };
}

// Paper obs_type → field of a vitals set; these go through the vitals service (ranges, EWS, no live alerts)
const VITAL_FIELDS: Record<string, keyof RecordVitalsInput> = {
  temp: 'temp',
  pulse: 'pulse',
  bp_sys: 'bpSys',
  bp_dia: 'bpDia',
  rr: 'rr',
  spo2: 'spo2',
  o2_flow: 'o2Flow',
  gcs: 'gcs',
  pain: 'pain',
  sugar: 'sugar',
  height: 'height',
  weight: 'weight',
};

/** The open scheduled dose a paper entry refers to */
async function resolveDose(hospitalId: string, encounterId: string, med: DowntimeEntryInput['medications'][number]) {
  if (med.administrationId) {
    const admin = await prisma.medicationAdministration.findFirst({
      where: { id: med.administrationId, hospitalId },
      select: { id: true, encounterId: true },
    });
    if (!admin || admin.encounterId !== encounterId) throw httpError(404, 'DOSE_NOT_FOUND', 'Dose not found for this encounter');
    return admin.id;
  }
  const order = await prisma.medicationOrder.findFirst({
    where: { id: med.medicationOrderId, hospitalId, encounterId },
    select: { id: true, status: true },
  });
  if (!order) throw httpError(404, 'ORDER_NOT_FOUND', 'Medication order not found for this encounter');
  if (!GIVEABLE_ORDER_STATUSES.includes(order.status)) {
    throw httpError(409, 'ORDER_NOT_ACTIVE', `Medication order is ${order.status}`);
  }
  // The due dose nearest to the time on the paper chart, within 12 hours
  const at = new Date(med.givenAt);
  const candidates = await prisma.medicationAdministration.findMany({
    where: {
      hospitalId,
      encounterId,
      medicationOrderId: order.id,
      kind: 'scheduled',
      status: { in: ['due', 'in_progress'] },
      dueAt: { gte: new Date(at.getTime() - 12 * 3600000), lte: new Date(at.getTime() + 12 * 3600000) },
    },
    select: { id: true, dueAt: true },
  });
  if (!candidates.length) throw httpError(404, 'NO_MATCHING_DOSE', 'No due dose of this order within 12 hours of the charted time');
  candidates.sort((a, b) => Math.abs(a.dueAt!.getTime() - at.getTime()) - Math.abs(b.dueAt!.getTime() - at.getTime()));
  return candidates[0].id;
}

async function recordEntry(
  hospitalId: string,
  userId: string,
  userRole: string,
  entry: DowntimeEntryInput,
): Promise<DowntimeEntryResult> {
  const access = await evaluateNurseAccess(hospitalId, userId, { encounterId: entry.encounterId }).catch(() => null);
  if (!access) {
    return { encounterId: entry.encounterId, ok: false, error: { code: 'NOT_FOUND', message: 'Encounter not found' }, items: [] };
  }
  if (!access.allowed) {
    return {
      encounterId: entry.encounterId,
      ok: false,
      error: { code: 'NURSE_ACCESS_DENIED', message: 'You are not assigned to this patient' },
      items: [],
    };
  }
  const encounter = await prisma.encounter.findFirst({ where: { id: entry.encounterId, hospitalId } });
  if (!encounter) {
    return { encounterId: entry.encounterId, ok: false, error: { code: 'NOT_FOUND', message: 'Encounter not found' }, items: [] };
  }

  const items: DowntimeItemResult[] = [];
  const tag = (text?: string) => `[DOWNTIME] ${text ?? entry.downtimeReason}`.slice(0, 200);

  // 1. Observations: vitals grouped into one set per charted time; other readings stored as they are
  const sets = new Map<string, { indexes: number[]; input: Record<string, unknown> }>();
  for (const [index, obs] of entry.observations.entries()) {
    const field = VITAL_FIELDS[obs.obsType];
    if (field && obs.valueNum !== undefined) {
      const set = sets.get(obs.recordedAt) ?? { indexes: [], input: { recordedAt: obs.recordedAt, downtimeEntry: true, note: tag(obs.note) } };
      set.indexes.push(index);
      set.input[field] = obs.valueNum;
      sets.set(obs.recordedAt, set);
      continue;
    }
    try {
      const created = await prisma.observation.create({
        data: {
          hospitalId,
          patientId: encounter.patientId,
          encounterId: encounter.id,
          obsType: obs.obsType,
          subType: obs.subType,
          valueNum: obs.valueNum ?? null,
          valueText: obs.valueText ?? (obs.valueNum !== undefined ? String(obs.valueNum) : null),
          unit: obs.unit,
          note: tag(obs.note),
          recordedAt: new Date(obs.recordedAt),
          recordedBy: userId,
          recordedRole: userRole,
          downtimeEntry: true,
        },
      });
      items.push({ kind: 'observation', index, ok: true, id: String(created.id) });
    } catch (err) {
      items.push({ kind: 'observation', index, ok: false, error: errorOf(err) });
    }
  }
  for (const set of sets.values()) {
    const parsed = RecordVitalsSchema.shape.body.safeParse(set.input);
    if (!parsed.success) {
      const error = { code: 'VALIDATION_ERROR', message: parsed.error.issues.map((i) => i.message).join('; ') };
      for (const index of set.indexes) items.push({ kind: 'observation', index, ok: false, error });
      continue;
    }
    try {
      const res = await recordVitalsSet(hospitalId, encounter.id, userId, userRole, parsed.data);
      const ids = res.observations.map((o) => o.id);
      for (const index of set.indexes) items.push({ kind: 'observation', index, ok: true, id: ids });
    } catch (err) {
      for (const index of set.indexes) items.push({ kind: 'observation', index, ok: false, error: errorOf(err) });
    }
  }

  // 2. Notes: written now, applying to the time on paper
  for (const [index, note] of entry.clinicalNotes.entries()) {
    try {
      const created = await prisma.clinicalNote.create({
        data: {
          hospitalId,
          patientId: encounter.patientId,
          encounterId: encounter.id,
          noteType: note.noteType,
          freeText: `[DOWNTIME ENTRY] ${note.freeText}`,
          content: { ...(note.content ?? {}), downtimeReason: entry.downtimeReason, originalRecordedAt: note.recordedAt },
          authorId: userId,
          authorRole: userRole,
          appliesAt: new Date(note.recordedAt),
          status: 'signed',
          signedAt: new Date(),
          downtimeEntry: true,
        },
      });
      items.push({ kind: 'clinical_note', index, ok: true, id: created.id });
    } catch (err) {
      items.push({ kind: 'clinical_note', index, ok: false, error: errorOf(err) });
    }
  }

  // 3. Doses: through the normal give / not-given path (identity was confirmed at the bedside on paper)
  for (const [index, med] of entry.medications.entries()) {
    try {
      const administrationId = await resolveDose(hospitalId, encounter.id, med);
      if (med.status === 'given') {
        await administerDose(hospitalId, administrationId, userId, userRole, {
          identityMethod: 'manual',
          identityConfirmed: true,
          doseGiven: med.doseGiven!,
          doseUnit: med.doseUnit!,
          route: med.route!,
          site: med.site,
          batchNo: med.batchNo,
          confirmationToken: med.confirmationToken,
          witnessToken: med.witnessToken,
          performedAt: med.givenAt,
          reason: med.reason,
          downtimeEntry: true,
        });
      } else {
        await markDoseNotGiven(hospitalId, administrationId, userId, userRole, {
          status: med.status,
          reason: med.reason!,
          performedAt: med.givenAt,
          downtimeEntry: true,
        });
      }
      items.push({ kind: 'medication', index, ok: true, id: administrationId });
    } catch (err) {
      items.push({ kind: 'medication', index, ok: false, error: errorOf(err) });
    }
  }

  const recorded = items.filter((i) => i.ok).length;
  await audit({
    hospitalId,
    userId,
    module: 'nurse',
    action: 'nurse.downtime_back_entry',
    entityId: encounter.id,
    newValues: { downtimeReason: entry.downtimeReason, recorded, rejected: items.length - recorded },
  });
  return { encounterId: encounter.id, ok: items.every((i) => i.ok), items };
}

export async function recordDowntimeBatch(
  hospitalId: string,
  userId: string,
  userRole: string,
  input: DowntimeBatchEntryInput,
) {
  const entries: DowntimeEntryInput[] = 'entries' in input ? input.entries : [input];
  const results: DowntimeEntryResult[] = [];
  for (const entry of entries) results.push(await recordEntry(hospitalId, userId, userRole, entry));

  const items = results.flatMap((r) => r.items);
  return {
    success: results.every((r) => r.ok),
    recorded: items.filter((i) => i.ok).length,
    rejected: items.filter((i) => !i.ok).length + results.filter((r) => r.error).length,
    results,
  };
}

/**
 * Retrieves audit log of all entries reconciled from downtime paper charting.
 */
export async function getDowntimeReconciliationLog(hospitalId: string, encounterId?: string) {
  const whereClause: any = { hospitalId, downtimeEntry: true };
  if (encounterId) whereClause.encounterId = encounterId;

  const [observations, clinicalNotes, medications] = await Promise.all([
    prisma.observation.findMany({
      where: whereClause,
      include: {
        patient: { select: { fullName: true, patientNo: true } },
        recorder: { select: { name: true } },
      },
      orderBy: { recordedAt: 'desc' },
      take: 100,
    }),
    prisma.clinicalNote.findMany({
      where: whereClause,
      include: {
        patient: { select: { fullName: true, patientNo: true } },
        author: { select: { name: true } },
      },
      orderBy: { appliesAt: 'desc' },
      take: 100,
    }),
    prisma.medicationAdministration.findMany({
      where: whereClause,
      include: {
        patient: { select: { fullName: true, patientNo: true } },
        adminUser: { select: { name: true } },
        medicationOrder: { select: { name: true, dose: true } },
      },
      orderBy: { givenAt: 'desc' },
      take: 100,
    }),
  ]);

  return {
    totalDowntimeObservations: observations.length,
    totalDowntimeNotes: clinicalNotes.length,
    totalDowntimeMedications: medications.length,
    observations: observations.map((o) => ({
      id: String(o.id),
      patientName: o.patient.fullName,
      uhid: o.patient.patientNo,
      obsType: o.obsType,
      value: o.valueText || (o.valueNum !== null ? Number(o.valueNum) : null),
      unit: o.unit,
      recordedAt: o.recordedAt,
      enteredAt: o.enteredAt,
      enteredBy: o.recorder.name,
      note: o.note,
    })),
    clinicalNotes: clinicalNotes.map((n) => ({
      id: n.id,
      patientName: n.patient.fullName,
      uhid: n.patient.patientNo,
      noteType: n.noteType,
      freeText: n.freeText,
      appliesAt: n.appliesAt,
      writtenAt: n.writtenAt,
      enteredBy: n.author.name,
    })),
    medications: medications.map((m) => ({
      id: m.id,
      patientName: m.patient.fullName,
      uhid: m.patient.patientNo,
      drugName: m.medicationOrder?.name || 'Medication',
      status: m.status,
      doseGiven: m.doseGiven,
      givenAt: m.givenAt,
      enteredBy: m.adminUser?.name,
      batchNo: m.batchNo,
    })),
  };
}
