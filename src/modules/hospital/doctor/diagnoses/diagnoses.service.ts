import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';

export interface CreateDiagnosisInput {
  patientId?: string;
  encounterId?: string | null;
  code?: string | null; // ICD-10
  text: string;
  dxType: 'provisional' | 'final' | 'secondary';
  isPrimary?: boolean;
}

export interface UpdateDiagnosisInput {
  status?: 'active' | 'resolved' | 'inactive' | 'refuted';
  isPrimary?: boolean;
  dxType?: 'provisional' | 'final' | 'secondary';
  code?: string | null;
  text?: string;
}

export async function listDiagnoses(
  hospitalId: string,
  filters: { patientId?: string; encounterId?: string; status?: string },
) {
  const where: any = { hospitalId };
  if (filters.patientId) where.patientId = filters.patientId;
  if (filters.encounterId) where.encounterId = filters.encounterId;
  if (filters.status) where.status = filters.status;

  return prisma.diagnosis.findMany({
    where,
    orderBy: [{ isPrimary: 'desc' }, { recordedAt: 'desc' }],
    include: {
      recorder: { select: { id: true, name: true } },
    },
  });
}

export async function createDiagnosis(
  hospitalId: string,
  userId: string,
  input: CreateDiagnosisInput,
) {
  let patientId = input.patientId;

  if (!patientId && input.encounterId) {
    const enc = await prisma.encounter.findFirst({
      where: { id: input.encounterId, hospitalId },
      select: { patientId: true },
    });
    if (enc) {
      patientId = enc.patientId;
    }
  }

  if (!patientId) {
    throw new Error('PATIENT_ID_REQUIRED');
  }

  return prisma.$transaction(async (tx) => {
    // If setting as primary, unset other primaries for this encounter
    if (input.isPrimary && input.encounterId) {
      await tx.diagnosis.updateMany({
        where: { hospitalId, encounterId: input.encounterId, isPrimary: true },
        data: { isPrimary: false },
      });
    }

    const diagnosis = await tx.diagnosis.create({
      data: {
        hospitalId,
        patientId,
        encounterId: input.encounterId ?? null,
        code: input.code ?? null,
        text: input.text,
        dxType: input.dxType,
        isPrimary: input.isPrimary ?? false,
        status: 'active',
        recordedBy: userId,
      },
      include: {
        recorder: { select: { id: true, name: true } },
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'diagnosis.created',
      module: 'clinical',
      entityId: diagnosis.id,
      newValues: { text: diagnosis.text, code: diagnosis.code, dxType: diagnosis.dxType, isPrimary: diagnosis.isPrimary },
    });

    return diagnosis;
  });
}

export async function updateDiagnosis(
  hospitalId: string,
  diagnosisId: string,
  userId: string,
  input: UpdateDiagnosisInput,
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.diagnosis.findFirst({
      where: { id: diagnosisId, hospitalId },
    });

    if (!existing) {
      throw new Error('DIAGNOSIS_NOT_FOUND');
    }

    if (input.isPrimary && existing.encounterId) {
      await tx.diagnosis.updateMany({
        where: { hospitalId, encounterId: existing.encounterId, isPrimary: true, id: { not: diagnosisId } },
        data: { isPrimary: false },
      });
    }

    const resolvedAt = input.status === 'resolved' ? new Date() : (input.status === 'active' ? null : existing.resolvedAt);

    const updated = await tx.diagnosis.update({
      where: { id: diagnosisId },
      data: {
        ...(input.status ? { status: input.status, resolvedAt } : {}),
        ...(input.isPrimary !== undefined ? { isPrimary: input.isPrimary } : {}),
        ...(input.dxType ? { dxType: input.dxType } : {}),
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.text ? { text: input.text } : {}),
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'diagnosis.updated',
      module: 'clinical',
      entityId: diagnosisId,
      oldValues: { status: existing.status, isPrimary: existing.isPrimary },
      newValues: { status: updated.status, isPrimary: updated.isPrimary },
    });

    return updated;
  });
}
