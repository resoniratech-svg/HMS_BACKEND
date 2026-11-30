import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';

export interface CreateAllergyInput {
  category: string; // 'drug' | 'food' | 'environmental' | 'other'
  substance: string;
  drugCode?: string | null;
  reaction?: string | null;
  severity?: string | null; // 'mild' | 'moderate' | 'severe'
  source?: string; // 'patient' | 'family' | 'chart' | 'external'
  verified?: boolean;
}

export interface UpdateAllergyInput {
  status?: string; // 'active' | 'inactive' | 'refuted'
  reaction?: string | null;
  severity?: string | null;
}

export async function listPatientAllergies(hospitalId: string, patientId: string, status?: string) {
  const where: any = { hospitalId, patientId };
  if (status) {
    where.status = status;
  }
  return prisma.allergy.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      creator: { select: { id: true, name: true } },
      verifier: { select: { id: true, name: true } },
    },
  });
}

export async function createAllergy(
  hospitalId: string,
  patientId: string,
  userId: string,
  input: CreateAllergyInput,
) {
  const verifiedAt = input.verified ? new Date() : null;
  const verifiedBy = input.verified ? userId : null;

  const allergy = await prisma.allergy.create({
    data: {
      hospitalId,
      patientId,
      category: input.category,
      substance: input.substance,
      drugCode: input.drugCode ?? null,
      reaction: input.reaction ?? null,
      severity: input.severity ?? 'moderate',
      source: input.source ?? 'patient_told',
      status: 'active',
      verifiedBy,
      verifiedAt,
      createdBy: userId,
    },
    include: {
      creator: { select: { id: true, name: true } },
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'allergy.created',
    module: 'clinical',
    entityId: allergy.id,
    newValues: { substance: allergy.substance, category: allergy.category, severity: allergy.severity },
  });

  return allergy;
}

export async function updateAllergy(
  hospitalId: string,
  allergyId: string,
  userId: string,
  input: UpdateAllergyInput,
) {
  const existing = await prisma.allergy.findFirst({
    where: { id: allergyId, hospitalId },
  });

  if (!existing) {
    throw new Error('ALLERGY_NOT_FOUND');
  }

  const updated = await prisma.allergy.update({
    where: { id: allergyId },
    data: {
      ...(input.status ? { status: input.status } : {}),
      ...(input.reaction !== undefined ? { reaction: input.reaction } : {}),
      ...(input.severity ? { severity: input.severity } : {}),
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'allergy.updated',
    module: 'clinical',
    entityId: allergyId,
    oldValues: { status: existing.status, severity: existing.severity },
    newValues: { status: updated.status, severity: updated.severity },
  });

  return updated;
}
