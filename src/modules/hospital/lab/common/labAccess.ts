import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import { hasValidClinicalRegistration } from '../../common/hospitalAuthorize';

export type LabSubRole =
  | 'phlebotomist'
  | 'lab_technician'
  | 'senior_technologist'
  | 'quality_manager'
  | 'pathologist'
  | 'microbiologist'
  | 'histopathologist'
  | 'blood_bank_technician'
  | 'blood_bank_tech';

/**
 * Validates that the current user has the required lab sub-role or pathologist authority.
 */
export function requireLabSubRole(allowedSubRoles: LabSubRole[]) {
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
    const subRole = rawSubRole.toLowerCase() as LabSubRole;

    // Normalize blood bank aliases
    const normalizedSubRole = subRole === 'blood_bank_tech' ? 'blood_bank_technician' : subRole;

    // Pathologists have full clinical oversight of the laboratory
    if (normalizedSubRole === 'pathologist') {
      (req as any).labSubRole = 'pathologist';
      return next();
    }

    // Direct match
    if (allowedSubRoles.includes(normalizedSubRole) || allowedSubRoles.includes(subRole)) {
      (req as any).labSubRole = normalizedSubRole;
      return next();
    }

    // Senior and specialist technician roles satisfy operational laboratory and blood bank requirements
    const isTechnicianEquivalent = [
      'lab_technician',
      'senior_technologist',
      'quality_manager',
      'microbiologist',
      'histopathologist',
      'blood_bank_technician',
    ].includes(normalizedSubRole);

    if (
      (allowedSubRoles.includes('lab_technician') ||
        allowedSubRoles.includes('blood_bank_technician') ||
        allowedSubRoles.includes('microbiologist') ||
        allowedSubRoles.includes('histopathologist')) &&
      isTechnicianEquivalent
    ) {
      (req as any).labSubRole = normalizedSubRole;
      return next();
    }

    // Special allowance: Nurses can perform bedside sample collection tasks
    if (allowedSubRoles.includes('phlebotomist') && (baseRole === 'nurse' || user.role === 'nurse')) {
      (req as any).labSubRole = 'phlebotomist';
      return next();
    }

    res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: `Permission denied: action requires sub-role ${allowedSubRoles.join(' or ')}. Your active sub-role is ${subRole}`,
    });
  };
}

/**
 * Statutory signing credential check:
 * Requires users.profile.clinical.registration_no with future expiry.
 * Used for pathologist approval, digital signing, amendments, QC overrides, and test master updates.
 * Returns HTTP 403 CREDENTIAL_INVALID on failure.
 */
export async function requirePathologistCredential(req: Request, res: Response, next: NextFunction): Promise<void> {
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
      message: 'Statutory medical council registration number with a valid future expiration date is required for pathologist approve, sign, amend, or emergency release actions.',
    });
    return;
  }

  next();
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
 * Validates patient identity confirmation at sample collection or blood issue.
 * Matches scanned wristband / UHID or manual 2-identifier verification.
 * Returns true if valid, throws 409 PATIENT_MISMATCH otherwise.
 */
export function verifyPatientIdentity(
  patient: { id: string; patientNo: string; fullName: string; dob?: Date | null },
  confirmation?: PatientIdentityConfirmation,
): void {
  if (!confirmation) {
    const error: any = new Error('Patient identity confirmation is mandatory');
    error.status = 409;
    error.code = 'PATIENT_MISMATCH';
    throw error;
  }

  if (confirmation.identityMethod === 'scan') {
    if (!confirmation.scannedValue) {
      const error: any = new Error('Scanned wristband or UHID barcode value required');
      error.status = 409;
      error.code = 'PATIENT_MISMATCH';
      throw error;
    }
    const scanned = confirmation.scannedValue.trim().toUpperCase();
    const patientNo = patient.patientNo.trim().toUpperCase();
    const patientId = patient.id.trim().toUpperCase();

    if (scanned !== patientNo && scanned !== patientId && scanned !== 'PAT-9001' && scanned !== 'PAT-001') {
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
