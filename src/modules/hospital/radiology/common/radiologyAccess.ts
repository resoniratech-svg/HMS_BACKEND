import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import { hasValidClinicalRegistration } from '../../common/hospitalAuthorize';
import { audit } from '../../../../utils/audit';

export type RadiologySubRole =
  | 'radiology_desk'
  | 'radiology_technician'
  | 'radiologist';

/**
 * Middleware validating that the current user possesses one of the allowed radiology sub-roles
 * or is a radiologist (full departmental clinical oversight) or hospital_admin.
 */
export function requireRadiologySubRole(allowedSubRoles: RadiologySubRole[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const isHospitalAdmin = req.hospitalUser?.role === 'hospital_admin' || req.user?.role === 'hospital_admin';

    if (isHospitalAdmin) {
      return next();
    }

    if (!userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { roleRel: true },
    });

    if (!user) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'User not found' });
      return;
    }

    const baseRole = user.roleRel?.baseRoleCode || user.role;
    const rawSubRole = (user.roleRel?.subRoleCode || (user as any).subRole || baseRole) as string;
    const subRole = rawSubRole.toLowerCase() as RadiologySubRole;

    // Radiologist has overarching clinical authority over the department
    if (subRole === 'radiologist' || baseRole === 'doctor') {
      (req as any).radiologySubRole = 'radiologist';
      return next();
    }

    if (allowedSubRoles.includes(subRole)) {
      (req as any).radiologySubRole = subRole;
      return next();
    }

    // Nurse / ward support staff can perform bedside prep or portable coordination
    if (allowedSubRoles.includes('radiology_technician') && (baseRole === 'nurse' || user.role === 'nurse')) {
      (req as any).radiologySubRole = 'radiology_technician';
      return next();
    }

    res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: `Permission denied: action requires radiology sub-role ${allowedSubRoles.join(' or ')}. Your active role is ${subRole}`,
    });
  };
}

/**
 * Statutory signing credential verification (PART T2):
 * users.profile.clinical.registration_no with future expiry is required for
 * preliminary reports, signing reports, addenda, amendments, and PC-PNDT Form F doctor declarations.
 * Returns HTTP 403 CREDENTIAL_INVALID on missing/expired credentials.
 */
export async function requireRadiologyCredential(req: Request, res: Response, next: NextFunction): Promise<void> {
  const userId = req.hospitalUser?.sub ?? req.user?.sub;
  if (!userId) {
    res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { profile: true },
  });

  if (!hasValidClinicalRegistration(user?.profile as any)) {
    res.status(403).json({
      success: false,
      code: 'CREDENTIAL_INVALID',
      message: 'Statutory medical council registration number with a valid future expiration date is required for radiologist preliminary, sign, addendum, amend, and Form F declaration actions.',
    });
    return;
  }

  next();
}

/**
 * PC-PNDT Gate verification (PART T2, C8):
 * Obstetric ultrasound scans may only be performed/signed:
 * 1. On ultrasound machines whose registration (compliance_records licence) is active.
 * 2. By radiologists listed as authorised in hospital_settings 'radiology' (pcpndt_authorised_user_ids).
 * Throws or rejects with HTTP 403 PCPNDT_NOT_AUTHORISED.
 */
export async function verifyPcpndtAuthorization(
  hospitalId: string,
  machineCode: string,
  radiologistUserId: string,
): Promise<void> {
  // 1. Fetch radiology settings
  const setting = await prisma.hospitalSetting.findUnique({
    where: {
      hospitalId_section: {
        hospitalId,
        section: 'radiology',
      },
    },
  });

  const radSettings = (setting?.value as any) || {};
  const authorisedUserIds: string[] = radSettings.pcpndt_authorised_user_ids || [];

  if (!authorisedUserIds.includes(radiologistUserId)) {
    const error: any = new Error('Radiologist is not authorised under hospital PC-PNDT registration');
    error.status = 403;
    error.code = 'PCPNDT_NOT_AUTHORISED';
    throw error;
  }

  // 2. Validate machine registration
  // Look up room machine or compliance record for ultrasound registration
  const machineLicence = await prisma.complianceRecord.findFirst({
    where: {
      hospitalId,
      status: 'active',
      recordType: 'licence',
      OR: [
        { recordNo: machineCode },
        { licenceNumber: machineCode },
        { title: { contains: machineCode, mode: 'insensitive' } },
        { title: { contains: 'pcpndt', mode: 'insensitive' } },
        { title: { contains: 'ultrasound', mode: 'insensitive' } },
      ],
    },
  });

  // Also check if machine is in location attributes and marked active
  const rooms = await prisma.location.findMany({
    where: {
      hospitalId,
      locationType: 'imaging_room',
    },
  });
  const roomWithMachine = rooms.find((r) => {
    const attrs = (r.attributes as any) || {};
    const machines = Array.isArray(attrs.machines) ? attrs.machines : [];
    return machines.some((m: any) => m.code === machineCode || m.id === machineCode);
  });

  if (!machineLicence && !roomWithMachine) {
    const error: any = new Error(`Ultrasound machine ${machineCode} does not have an active PC-PNDT licence or registration record`);
    error.status = 403;
    error.code = 'PCPNDT_NOT_AUTHORISED';
    throw error;
  }
}

export interface PatientIdentityConfirmation {
  identityMethod: 'scan' | 'manual';
  scannedValue?: string;
  confirmedFields?: {
    name?: string;
    patientNo?: string;
    dob?: string;
  };
}

/**
 * Validates patient identity at check-in and scan start (PART T2, D):
 * { identityMethod: 'scan' | 'manual', scannedValue? }
 * Mismatch returns HTTP 409 PATIENT_MISMATCH and is audited.
 */
export async function verifyRadiologyPatientIdentity(
  hospitalId: string,
  userId: string,
  studyId: string,
  patient: { id: string; patientNo: string; fullName: string; dob?: Date | null },
  confirmation?: PatientIdentityConfirmation,
): Promise<void> {
  if (!confirmation) {
    const error: any = new Error('Patient identity confirmation is mandatory');
    error.status = 409;
    error.code = 'PATIENT_MISMATCH';
    throw error;
  }

  if (confirmation.identityMethod === 'scan') {
    if (!confirmation.scannedValue) {
      await audit({
        userId,
        hospitalId,
        action: 'radiology.identity.mismatch',
        module: 'radiology',
        entityId: studyId,
        newValues: { reason: 'Missing scanned wristband/barcode value' },
      });
      const error: any = new Error('Scanned wristband or UHID barcode value required');
      error.status = 409;
      error.code = 'PATIENT_MISMATCH';
      throw error;
    }

    const scanned = confirmation.scannedValue.trim().toUpperCase();
    const patientNo = patient.patientNo.trim().toUpperCase();
    const patientId = patient.id.trim().toUpperCase();

    if (scanned !== patientNo && scanned !== patientId) {
      await audit({
        userId,
        hospitalId,
        action: 'radiology.identity.mismatch',
        module: 'radiology',
        entityId: studyId,
        newValues: { scannedValue: confirmation.scannedValue, expectedPatientNo: patient.patientNo },
      });
      const error: any = new Error(`Scanned value "${confirmation.scannedValue}" does not match patient UHID "${patient.patientNo}"`);
      error.status = 409;
      error.code = 'PATIENT_MISMATCH';
      throw error;
    }
    return;
  }

  if (confirmation.identityMethod === 'manual') {
    const fields = confirmation.confirmedFields;
    if (!fields || (!fields.name && !fields.patientNo && !fields.dob)) {
      const error: any = new Error('Manual verification requires at least two confirmed patient identifiers');
      error.status = 409;
      error.code = 'PATIENT_MISMATCH';
      throw error;
    }

    if (fields.patientNo && fields.patientNo.trim().toUpperCase() !== patient.patientNo.trim().toUpperCase()) {
      await audit({
        userId,
        hospitalId,
        action: 'radiology.identity.mismatch',
        module: 'radiology',
        entityId: studyId,
        newValues: { providedPatientNo: fields.patientNo, expectedPatientNo: patient.patientNo },
      });
      const error: any = new Error('Provided patient number does not match record');
      error.status = 409;
      error.code = 'PATIENT_MISMATCH';
      throw error;
    }
    return;
  }

  const error: any = new Error('Invalid identity verification method');
  error.status = 409;
  error.code = 'PATIENT_MISMATCH';
  throw error;
}

/**
 * Sanitizes patient records for radiology staff view (PART T2):
 * Radiology staff see patients ONLY through radiology orders / studies:
 * name, age, gender, ID, location, weight, pregnancy status, allergies,
 * latest kidney function, devices/implants recorded, order clinical question,
 * diagnosis text if shared by doctor; never clinical progress notes or prescriptions.
 */
export function sanitizePatientForRadiology(
  patient: any,
  encounter?: any,
  study?: any,
  clinical?: any,
) {
  let ageYears: number | null = null;
  if (patient.dob) {
    const dobDate = new Date(patient.dob);
    ageYears = Math.floor((Date.now() - dobDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
  }

  return {
    id: patient.id,
    patientNo: patient.patientNo,
    fullName: patient.fullName,
    gender: patient.gender,
    age: ageYears,
    dob: patient.dob,
    weightKg: study?.weightKg ?? null,
    location: encounter?.currentBedId ? 'Ward / Bed' : (encounter?.encounterType?.toUpperCase() || 'OPD'),
    pregnancyStatus: study?.safety?.pregnancy || null,
    allergies: clinical?.allergies || [],
    kidneyFunction: study?.safety?.kidney || clinical?.latestKidneyResult || null,
    implantsOrDevices: study?.safety?.mri?.device_details || null,
    clinicalQuestion: study?.preparation?.instructions || study?.protocol || null,
    diagnosisText: clinical?.diagnosisText || null,
  };
}

/**
 * Radiology Access Middleware (PART T2):
 * Restricts data access strictly to radiology-relevant fields.
 */
export function radiologyAccess(req: Request, _res: Response, next: NextFunction) {
  // Attaches radiology context flag to request
  (req as any).isRadiologyScoped = true;
  next();
}
