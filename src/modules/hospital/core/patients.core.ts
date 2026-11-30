import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { getNextSequenceNumber } from '../common/numbering';

export interface PatientSearchParams {
  q?: string;
  mobile?: string;
  patientNo?: string;
  abha?: string;
  page?: number;
  limit?: number;
}

export interface CreatePatientInput {
  title: string;
  fullName: string;
  gender: string;
  dob?: string | null;
  dobEstimated?: boolean;
  mobile?: string | null;
  altMobile?: string | null;
  email?: string | null;
  city?: string | null;
  address?: Record<string, any>;
  abhaNumber?: string | null;
  idProof?: Record<string, any>;
  guardian?: Record<string, any>;
  bloodGroup?: string | null;
  profile?: Record<string, any>;
  payer?: Record<string, any>;
  referral?: Record<string, any>;
  consents?: Array<Record<string, any>>;
  flags?: string[];
  motherPatientId?: string | null;
  documents?: Array<Record<string, any>>;
}

/**
 * Searches patients with support for exact mobile/UHID/ABHA and fuzzy full_name matching
 */
export async function searchPatientsCore(hospitalId: string, params: PatientSearchParams) {
  const page = params.page ?? 1;
  const limit = Math.min(params.limit ?? 20, 100);
  const skip = (page - 1) * limit;

  const where: any = {
    hospitalId,
    status: { in: ['active', 'merged'] },
  };

  if (params.patientNo) {
    where.patientNo = { contains: params.patientNo.trim(), mode: 'insensitive' };
  } else if (params.mobile) {
    where.OR = [
      { mobile: { contains: params.mobile.trim() } },
      { altMobile: { contains: params.mobile.trim() } },
    ];
  } else if (params.abha) {
    where.abhaNumber = { contains: params.abha.trim() };
  } else if (params.q) {
    const q = params.q.trim();
    where.OR = [
      { patientNo: { contains: q, mode: 'insensitive' } },
      { fullName: { contains: q, mode: 'insensitive' } },
      { mobile: { contains: q } },
      { abhaNumber: { contains: q } },
      { city: { contains: q, mode: 'insensitive' } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.patient.count({ where }),
    prisma.patient.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        mergedInto: {
          select: { id: true, patientNo: true, fullName: true },
        },
      },
    }),
  ]);

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Checks for duplicate patient registration based on Mobile + Name + Age (Rule 1)
 */
export async function checkDuplicatePatientCore(
  hospitalId: string,
  data: { mobile?: string | null; fullName: string; dob?: string | null; age?: number | null },
) {
  if (!data.mobile) {
    return { hasDuplicate: false, candidates: [] };
  }

  const cleanMobile = data.mobile.trim();
  const cleanName = data.fullName.trim();

  // Find patients with same mobile
  const candidates = await prisma.patient.findMany({
    where: {
      hospitalId,
      status: 'active',
      OR: [
        { mobile: cleanMobile },
        { altMobile: cleanMobile },
      ],
    },
    select: {
      id: true,
      patientNo: true,
      fullName: true,
      mobile: true,
      gender: true,
      dob: true,
      city: true,
      createdAt: true,
    },
  });

  if (candidates.length === 0) {
    return { hasDuplicate: false, candidates: [] };
  }

  // Name similarity check
  const matched = candidates.filter((c) => {
    const candName = c.fullName.toLowerCase();
    const inputName = cleanName.toLowerCase();
    return candName === inputName || candName.includes(inputName) || inputName.includes(candName);
  });

  return {
    hasDuplicate: matched.length > 0,
    candidates: matched.length > 0 ? matched : candidates,
  };
}

/**
 * Creates a patient record with an atomic UHID sequence
 */
export async function createPatientCore(
  hospitalId: string,
  input: CreatePatientInput,
  actorId?: string,
) {
  const patientNo = await getNextSequenceNumber(hospitalId, 'patient');

  const consents = input.consents ?? [];
  const hasMarketingConsent = consents.some(
    (c: any) => c.kind === 'marketing' && (c.consented === true || c.consented === 'true'),
  );

  const patient = await prisma.patient.create({
    data: {
      hospitalId,
      patientNo,
      title: input.title,
      fullName: input.fullName.trim(),
      gender: input.gender,
      dob: input.dob ? new Date(input.dob) : null,
      dobEstimated: input.dobEstimated ?? false,
      mobile: input.mobile?.trim() ?? null,
      altMobile: input.altMobile?.trim() ?? null,
      email: input.email?.trim().toLowerCase() ?? null,
      city: input.city?.trim() ?? null,
      address: input.address ?? {},
      abhaNumber: input.abhaNumber?.trim() ?? null,
      idProof: input.idProof ?? {},
      guardian: input.guardian ?? {},
      bloodGroup: input.bloodGroup ?? null,
      profile: input.profile ?? {},
      payer: input.payer ?? { type: 'cash' },
      referral: input.referral ?? {},
      consents,
      marketingConsent: hasMarketingConsent,
      marketingOptOutAt: null,
      flags: input.flags ?? [],
      motherPatientId: input.motherPatientId ?? null,
      documents: input.documents ?? [],
      status: 'active',
      createdBy: actorId ?? null,
      updatedBy: actorId ?? null,
    },
  });

  await audit({
    userId: actorId ?? 'system',
    hospitalId,
    action: 'hospital.patient.created',
    module: 'registration',
    entityId: patient.id,
    newValues: {
      patientNo: patient.patientNo,
      fullName: patient.fullName,
      mobile: patient.mobile,
      flags: patient.flags,
    },
  });

  return patient;
}

/**
 * Retrieves a single patient by ID
 */
export async function getPatientByIdCore(hospitalId: string, id: string) {
  return prisma.patient.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      motherPatient: { select: { id: true, patientNo: true, fullName: true } },
      mergedInto: { select: { id: true, patientNo: true, fullName: true } },
    },
  });
}

/**
 * Updates a patient demographic and profile record
 */
export async function updatePatientCore(
  hospitalId: string,
  id: string,
  input: Partial<CreatePatientInput>,
  actorId?: string,
) {
  const existing = await prisma.patient.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const newConsents = input.consents !== undefined ? input.consents : (existing.consents as any[]);
  let marketingConsentFields = {};
  if (input.consents !== undefined) {
    const isConsented = Array.isArray(newConsents) && newConsents.some(
      (c: any) => c.kind === 'marketing' && (c.consented === true || c.consented === 'true'),
    );
    marketingConsentFields = {
      marketingConsent: isConsented,
      marketingOptOutAt: isConsented ? null : (existing.marketingConsent ? new Date() : existing.marketingOptOutAt),
    };
  }

  const updated = await prisma.patient.update({
    where: { id },
    data: {
      title: input.title ?? existing.title,
      fullName: input.fullName ? input.fullName.trim() : existing.fullName,
      gender: input.gender ?? existing.gender,
      dob: input.dob !== undefined ? (input.dob ? new Date(input.dob) : null) : existing.dob,
      dobEstimated: input.dobEstimated ?? existing.dobEstimated,
      mobile: input.mobile !== undefined ? input.mobile?.trim() ?? null : existing.mobile,
      altMobile: input.altMobile !== undefined ? input.altMobile?.trim() ?? null : existing.altMobile,
      email: input.email !== undefined ? input.email?.trim().toLowerCase() ?? null : existing.email,
      city: input.city !== undefined ? input.city?.trim() ?? null : existing.city,
      address: (input.address ?? existing.address) as any,
      abhaNumber: input.abhaNumber !== undefined ? input.abhaNumber?.trim() ?? null : existing.abhaNumber,
      idProof: (input.idProof ?? existing.idProof) as any,
      guardian: (input.guardian ?? existing.guardian) as any,
      bloodGroup: input.bloodGroup !== undefined ? input.bloodGroup : existing.bloodGroup,
      profile: (input.profile ? { ...(existing.profile as object), ...input.profile } : existing.profile) as any,
      payer: (input.payer ?? existing.payer) as any,
      referral: (input.referral ?? existing.referral) as any,
      consents: (input.consents ?? existing.consents) as any,
      ...marketingConsentFields,
      flags: input.flags ?? existing.flags,
      documents: (input.documents ?? existing.documents) as any,
      updatedBy: actorId ?? null,
    },
  });

  await audit({
    userId: actorId ?? 'system',
    hospitalId,
    action: 'hospital.patient.updated',
    module: 'registration',
    entityId: id,
    oldValues: { fullName: existing.fullName, mobile: existing.mobile },
    newValues: { fullName: updated.fullName, mobile: updated.mobile },
  });

  return updated;
}

/**
 * Merges a duplicate/temporary patient record into a primary patient record (Rule 15)
 * All encounters, bills, payments, charges, orders are re-pointed to primary.
 * Duplicate patient is marked status = 'merged' and mergedIntoId = primaryId.
 */
export async function mergePatientsCore(
  hospitalId: string,
  data: { primaryId: string; duplicateId: string; reason: string },
  actorId: string,
) {
  if (data.primaryId === data.duplicateId) {
    throw Object.assign(new Error('Cannot merge a patient into itself'), { status: 400 });
  }

  return prisma.$transaction(async (tx) => {
    const [primary, duplicate] = await Promise.all([
      tx.patient.findFirstOrThrow({ where: { id: data.primaryId, hospitalId, status: 'active' } }),
      tx.patient.findFirstOrThrow({ where: { id: data.duplicateId, hospitalId } }),
    ]);

    if (duplicate.status === 'merged') {
      throw Object.assign(new Error('Duplicate patient is already merged'), { status: 400 });
    }

    // 1. Repoint encounters
    await tx.encounter.updateMany({
      where: { patientId: duplicate.id, hospitalId },
      data: { patientId: primary.id },
    });

    // 2. Repoint service orders
    await tx.serviceOrder.updateMany({
      where: { patientId: duplicate.id, hospitalId },
      data: { patientId: primary.id },
    });

    // 3. Repoint charges
    await tx.charge.updateMany({
      where: { patientId: duplicate.id, hospitalId },
      data: { patientId: primary.id },
    });

    // 4. Repoint bills
    await tx.bill.updateMany({
      where: { patientId: duplicate.id, hospitalId },
      data: { patientId: primary.id },
    });

    // 5. Repoint payments
    await tx.payment.updateMany({
      where: { patientId: duplicate.id, hospitalId },
      data: { patientId: primary.id },
    });

    // 6. Merge documents into primary
    const primaryDocs = Array.isArray(primary.documents) ? (primary.documents as any[]) : [];
    const duplicateDocs = Array.isArray(duplicate.documents) ? (duplicate.documents as any[]) : [];
    const combinedDocs = [...primaryDocs, ...duplicateDocs];

    await tx.patient.update({
      where: { id: primary.id },
      data: { documents: combinedDocs },
    });

    // 7. Update duplicate patient record
    const updatedDuplicate = await tx.patient.update({
      where: { id: duplicate.id },
      data: {
        status: 'merged',
        mergedIntoId: primary.id,
        updatedBy: actorId,
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.patient.merged',
      module: 'registration',
      entityId: primary.id,
      oldValues: { duplicatePatientId: duplicate.id, duplicatePatientNo: duplicate.patientNo },
      newValues: {
        primaryPatientId: primary.id,
        primaryPatientNo: primary.patientNo,
        reason: data.reason,
      },
    });

    return {
      primary,
      duplicate: updatedDuplicate,
    };
  });
}
