import { prisma } from '../../../../db/prisma';
import {
  searchPatientsCore,
  checkDuplicatePatientCore,
  createPatientCore,
  getPatientByIdCore,
  updatePatientCore,
  mergePatientsCore,
  CreatePatientInput,
} from '../../core/patients.core';
import { issueReferralTwinCoupons } from '../../coupons/coupons.service';
import { audit } from '../../../../utils/audit';

/**
 * Calculates estimated Date of Birth from age number and unit
 */
function estimateDob(age: number, unit: 'years' | 'months' | 'days' = 'years'): Date {
  const d = new Date();
  if (unit === 'years') {
    d.setFullYear(d.getFullYear() - age);
  } else if (unit === 'months') {
    d.setMonth(d.getMonth() - age);
  } else if (unit === 'days') {
    d.setDate(d.getDate() - age);
  }
  return d;
}

/**
 * Searches patients with search-before-register compliance (Rule 1)
 */
export async function searchPatients(
  hospitalId: string,
  query: { q?: string; mobile?: string; patientNo?: string; abha?: string; page?: number; limit?: number },
) {
  return searchPatientsCore(hospitalId, query);
}

/**
 * Checks for duplicate patient registration
 */
export async function checkDuplicatePatient(
  hospitalId: string,
  data: { mobile?: string | null; fullName: string; dob?: string | null; age?: number | null },
) {
  return checkDuplicatePatientCore(hospitalId, data);
}

/**
 * Registers a patient (Quick or Full registration)
 * Handles age calculation, referral twin coupons, and creates UHID
 */
export async function registerPatient(
  hospitalId: string,
  input: any,
  actorId: string,
) {
  let dob: string | null = input.dob ?? null;
  let dobEstimated = false;

  if (!dob && input.age !== undefined && input.age !== null) {
    dob = estimateDob(input.age, input.ageUnit ?? 'years').toISOString().split('T')[0];
    dobEstimated = true;
  }

  // Handle payer object structure
  const payerData = input.payerType && input.payerType !== 'cash'
    ? { type: input.payerType, ...(input.payer ?? {}) }
    : { type: 'cash', ...(input.payer ?? {}) };

  const patientInput: CreatePatientInput = {
    title: input.title,
    fullName: input.fullName,
    gender: input.gender,
    dob,
    dobEstimated,
    mobile: input.mobile,
    altMobile: input.altMobile,
    email: input.email,
    city: input.city,
    address: input.address,
    abhaNumber: input.abhaNumber,
    idProof: input.idProof,
    guardian: input.guardian,
    bloodGroup: input.bloodGroup,
    profile: input.profile,
    payer: payerData,
    referral: input.referral,
    consents: input.consents,
    flags: input.flags,
    documents: input.documents,
  };

  const patient = await createPatientCore(hospitalId, patientInput, actorId);

  // If referred by an existing patient, automatically issue twin referral coupons (Module 2e)
  let referralCoupons = null;
  if (input.referral?.type === 'patient' && input.referral?.ref_id) {
    try {
      const referringPatient = await prisma.patient.findFirst({
        where: { id: input.referral.ref_id, hospitalId },
        select: { id: true, fullName: true },
      });

      if (referringPatient) {
        referralCoupons = await issueReferralTwinCoupons(
          hospitalId,
          {
            referringPatientId: referringPatient.id,
            referringPatientName: referringPatient.fullName,
            referredPatientId: patient.id,
            referredPatientName: patient.fullName,
          },
          actorId,
        );
      }
    } catch {
      // Continue without blocking patient creation if coupon rule is not yet configured
    }
  }

  return {
    patient,
    referralCoupons,
  };
}

/**
 * Registers an unknown emergency patient with temporary UHID (Module 2g)
 */
export async function registerUnknownPatient(
  hospitalId: string,
  data: { gender: 'male' | 'female' | 'other' | 'unknown'; approxAge: number; broughtBy?: string; city?: string; notes?: string },
  actorId: string,
) {
  const genderTitle = data.gender === 'female' ? 'Ms' : 'Mr';
  const genderDesc = data.gender === 'female' ? 'Female' : data.gender === 'male' ? 'Male' : 'Patient';
  const fullName = `Unknown ${genderDesc} ~${data.approxAge}y`;
  const estimatedDob = estimateDob(data.approxAge, 'years').toISOString().split('T')[0];

  const patient = await createPatientCore(
    hospitalId,
    {
      title: genderTitle,
      fullName,
      gender: data.gender,
      dob: estimatedDob,
      dobEstimated: true,
      city: data.city || 'Unknown',
      flags: ['unknown', 'emergency'],
      profile: {
        broughtBy: data.broughtBy ?? null,
        notes: data.notes ?? null,
      },
    },
    actorId,
  );

  return patient;
}

/**
 * Registers a newborn linked to mother's record (Module 2g)
 */
export async function registerNewborn(
  hospitalId: string,
  data: { motherPatientId: string; gender: 'male' | 'female' | 'other'; timeOfBirth?: string; birthWeightKg?: number; notes?: string },
  actorId: string,
) {
  const mother = await getPatientByIdCore(hospitalId, data.motherPatientId);

  const fullName = `Baby of ${mother.fullName}`;
  const birthDate = data.timeOfBirth ? new Date(data.timeOfBirth) : new Date();

  const newborn = await createPatientCore(
    hospitalId,
    {
      title: 'Baby',
      fullName,
      gender: data.gender,
      dob: birthDate.toISOString().split('T')[0],
      dobEstimated: false,
      mobile: mother.mobile,
      city: mother.city,
      address: mother.address as Record<string, any>,
      motherPatientId: mother.id,
      flags: ['newborn'],
      profile: {
        birthWeightKg: data.birthWeightKg ?? null,
        timeOfBirth: data.timeOfBirth ?? birthDate.toISOString(),
        motherPatientNo: mother.patientNo,
        motherName: mother.fullName,
        notes: data.notes ?? null,
      },
    },
    actorId,
  );

  return newborn;
}

/**
 * Retrieves a non-clinical patient summary for receptionist profile view (Rule 2)
 */
export async function getPatientSummary(hospitalId: string, id: string) {
  const patient = await prisma.patient.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      motherPatient: { select: { id: true, patientNo: true, fullName: true } },
      mergedInto: { select: { id: true, patientNo: true, fullName: true } },
    },
  });

  // Fetch recent visits without any clinical details (Rule 2)
  const recentEncounters = await prisma.encounter.findMany({
    where: { patientId: patient.id, hospitalId },
    orderBy: { createdAt: 'desc' },
    take: 10,
    select: {
      id: true,
      encounterNo: true,
      encounterType: true,
      visitNumber: true,
      visitKind: true,
      status: true,
      queueStatus: true,
      createdAt: true,
      admittedAt: true,
      dischargedAt: true,
      doctorUser: { select: { id: true, name: true, employeeCode: true } },
      department: { select: { id: true, code: true, name: true } },
    },
  });

  // Fetch active deposits
  const deposits = await prisma.payment.findMany({
    where: { patientId: patient.id, hospitalId, paymentType: 'deposit', status: 'done' },
    select: { id: true, paymentNo: true, amount: true, createdAt: true },
  });

  // Fetch recent bills
  const bills = await prisma.bill.findMany({
    where: { patientId: patient.id, hospitalId },
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: {
      id: true,
      billNo: true,
      billType: true,
      totals: true,
      status: true,
      createdAt: true,
    },
  });

  return {
    patient,
    recentEncounters,
    deposits,
    bills,
  };
}

/**
 * Formats patient card data for printing (Module 2h)
 */
export async function getPatientCardPrintData(hospitalId: string, id: string) {
  const patient = await prisma.patient.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const hospital = await prisma.hospital.findUniqueOrThrow({
    where: { id: hospitalId },
    select: { name: true, phone: true, addressLine1: true, city: true, logoUrl: true },
  });

  return {
    hospitalName: hospital.name,
    hospitalPhone: hospital.phone,
    hospitalAddress: `${hospital.addressLine1}, ${hospital.city}`,
    logoUrl: hospital.logoUrl,
    patientNo: patient.patientNo,
    title: patient.title,
    fullName: patient.fullName,
    gender: patient.gender,
    dob: patient.dob,
    bloodGroup: patient.bloodGroup || 'N/A',
    mobile: patient.mobile || 'N/A',
    city: patient.city || 'N/A',
    emergencyContact: (patient.guardian as any)?.mobile || patient.mobile || 'N/A',
    barcodeText: patient.patientNo,
    registeredAt: patient.createdAt,
  };
}

/**
 * Adds an uploaded document to patient records
 */
export async function addPatientDocument(
  hospitalId: string,
  id: string,
  doc: { type: string; name: string; url: string },
  actorId: string,
) {
  const patient = await prisma.patient.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const docs = Array.isArray(patient.documents) ? (patient.documents as any[]) : [];
  const newDoc = {
    id: `doc-${Date.now()}`,
    ...doc,
    uploaded_at: new Date().toISOString(),
    uploaded_by: actorId,
  };

  const updated = await prisma.patient.update({
    where: { id: patient.id },
    data: {
      documents: [...docs, newDoc] as any,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.patient.document_added',
    module: 'registration',
    entityId: patient.id,
    newValues: { docType: doc.type, docName: doc.name },
  });

  return updated;
}

/**
 * Merges two patient records (Rule 15)
 */
export async function mergePatients(
  hospitalId: string,
  data: { primaryId: string; duplicateId: string; reason: string },
  actorId: string,
) {
  return mergePatientsCore(hospitalId, data, actorId);
}

/**
 * Searches referral sources (Employee / Patient / Partner)
 */
export async function searchReferralSources(
  hospitalId: string,
  type: 'employee' | 'patient' | 'partner' | 'doctor',
  query: string,
) {
  const q = query.trim();

  if (type === 'doctor') {
    return prisma.user.findMany({
      where: {
        hospitalId,
        role: { in: ['doctor', 'duty_doctor', 'consultant'] },
        status: 'active',
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { employeeCode: { contains: q, mode: 'insensitive' } },
                { mobile: { contains: q } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        name: true,
        role: true,
        employeeCode: true,
      },
      take: 20,
    });
  }

  if (type === 'employee') {
    return prisma.user.findMany({
      where: {
        hospitalId,
        status: 'active',
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { employeeCode: { contains: q, mode: 'insensitive' } },
          { mobile: { contains: q } },
        ],
      },
      select: {
        id: true,
        name: true,
        role: true,
        employeeCode: true,
      },
      take: 20,
    });
  }

  if (type === 'patient') {
    return prisma.patient.findMany({
      where: {
        hospitalId,
        status: 'active',
        OR: [
          { fullName: { contains: q, mode: 'insensitive' } },
          { patientNo: { contains: q, mode: 'insensitive' } },
          { mobile: { contains: q } },
        ],
      },
      select: {
        id: true,
        patientNo: true,
        fullName: true,
        mobile: true,
        city: true,
      },
      take: 20,
    });
  }

  if (type === 'partner') {
    return prisma.party.findMany({
      where: {
        hospitalId,
        partyType: 'referral_partner',
        status: 'active',
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { code: { contains: q, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        code: true,
        name: true,
        contact: true,
        attributes: true,
      },
      take: 20,
    });
  }

  return [];
}
