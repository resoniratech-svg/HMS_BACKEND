import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import { hasValidClinicalRegistration } from '../../common/hospitalAuthorize';
import { verifyAndConsumeSecondPersonToken } from '../../nurse/common/secondPersonToken';

export type PharmacySubRole = 'pharmacist' | 'pharmacy_incharge';

/**
 * Validates that the current user has the required pharmacy sub-role or pharmacy_incharge authority.
 */
export function requirePharmacySubRole(allowedSubRoles: PharmacySubRole[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const isHospitalAdmin =
      req.hospitalUser?.role === 'hospital_admin' ||
      req.user?.role === 'hospital_admin' ||
      req.user?.role === 'super_admin';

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
    const subRole = rawSubRole.toLowerCase() as PharmacySubRole;
    const userProfile = (user.profile as Record<string, any>) || {};

    // pharmacy_incharge has super-user oversight over pharmacy
    if (subRole === 'pharmacy_incharge' || userProfile.is_incharge || userProfile.pharmacy_incharge) {
      (req as any).pharmacySubRole = 'pharmacy_incharge';
      return next();
    }

    if (allowedSubRoles.includes(subRole)) {
      (req as any).pharmacySubRole = subRole;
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
 * Statutory credential check (PART T2):
 * Dispensing / billing of prescription items requires users.profile.clinical.registration_no (pharmacy council)
 * with future expiry; else 403 CREDENTIAL_INVALID.
 * OTC-only sales may be allowed to non-pharmacist counter staff if the hospital setting says so.
 */
export function requirePharmacistCredential(allowOtcCheck: boolean = false) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;

    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { profile: true },
    });

    const hasValidCredential = hasValidClinicalRegistration(user?.profile as any);

    if (hasValidCredential) {
      return next();
    }

    // If OTC check is allowed, check if hospital setting permits OTC by non-pharmacist
    if (allowOtcCheck) {
      const setting = await prisma.hospitalSetting.findUnique({
        where: { hospitalId_section: { hospitalId, section: 'pharmacy' } },
      });
      const pharmacyConfig = (setting?.value as Record<string, any>) ?? {};
      const otcAllowedByNonPharmacist = pharmacyConfig.otc_by_non_pharmacist === 'yes' || pharmacyConfig.otc_by_non_pharmacist === true;

      // Check if the sale kind is OTC
      const saleKind = req.body?.kind;
      if (otcAllowedByNonPharmacist && saleKind === 'otc') {
        return next();
      }
    }

    res.status(403).json({
      success: false,
      code: 'CREDENTIAL_INVALID',
      message: 'Active Pharmacy Council registration number with a future expiration date is required to dispense or bill prescription medicines.',
    });
  };
}

/**
 * Verifies a second-person witness token for controlled drug issue or wastage (PART T2, T5).
 * Reuses verifyAndConsumeSecondPersonToken from the nurse portal.
 */
export function verifyWitnessToken(
  witnessToken: string | undefined,
  hospitalId: string,
  currentUserId: string,
): { witnessUserId: string; witnessRole: string } {
  if (!witnessToken) {
    const err: any = new Error('Second-person witness confirmation token is required for controlled drugs.');
    err.status = 409;
    err.code = 'WITNESS_REQUIRED';
    throw err;
  }

  const result = verifyAndConsumeSecondPersonToken(witnessToken, hospitalId, currentUserId, ['witness', 'double_check', 'general']);
  return {
    witnessUserId: result.secondUserId,
    witnessRole: result.secondUserRole,
  };
}

/**
 * Pharmacy Clinical Shield (Rule 2, PART T2):
 * Pharmacy staff see patients through prescriptions / orders:
 * (name, age, gender, ID, mobile, weight, allergies, renal warning flag, doctor) - NEVER clinical notes.
 */
export function sanitizePrescriptionForPharmacy(orderGroup: {
  prescriptionNo: string;
  context: string;
  patient: {
    id: string;
    patientNo: string;
    fullName: string;
    gender: string;
    dob?: Date | null;
    mobile?: string | null;
    allergies?: Array<{ allergen: string; severity?: string; category?: string }>;
  };
  doctor: {
    id: string;
    name: string;
    employeeCode?: string | null;
    profile?: any;
  };
  encounter?: {
    id: string;
    encounterNo: string;
    encounterType: string;
    currentBed?: { id: string; name: string; code: string } | null;
  } | null;
  lines: any[];
  weightKg?: number | null;
  renalWarning?: boolean;
}) {
  return {
    prescriptionNo: orderGroup.prescriptionNo,
    context: orderGroup.context,
    patient: {
      id: orderGroup.patient.id,
      patientNo: orderGroup.patient.patientNo,
      fullName: orderGroup.patient.fullName,
      gender: orderGroup.patient.gender,
      dob: orderGroup.patient.dob,
      mobile: orderGroup.patient.mobile,
      allergies: orderGroup.patient.allergies?.map((a) => ({
        allergen: a.allergen,
        severity: a.severity,
        category: a.category,
      })) ?? [],
    },
    doctor: {
      id: orderGroup.doctor.id,
      name: orderGroup.doctor.name,
      registrationNo: (orderGroup.doctor.profile as any)?.clinical?.registration_no ?? null,
    },
    encounter: orderGroup.encounter ? {
      id: orderGroup.encounter.id,
      encounterNo: orderGroup.encounter.encounterNo,
      encounterType: orderGroup.encounter.encounterType,
      bed: orderGroup.encounter.currentBed ? `${orderGroup.encounter.currentBed.code} (${orderGroup.encounter.currentBed.name})` : null,
    } : null,
    weightKg: orderGroup.weightKg ?? null,
    renalWarning: orderGroup.renalWarning ?? false,
    lines: orderGroup.lines,
  };
}
