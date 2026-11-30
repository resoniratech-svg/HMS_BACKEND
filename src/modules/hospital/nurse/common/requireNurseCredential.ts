import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import { hasValidClinicalRegistration } from '../../common/hospitalAuthorize';

/**
 * Verifies that the nurse possesses a valid, non-expired statutory nursing council registration
 * before any charting write action (vitals, dose give, note sign, assessment, care plan).
 * Returns HTTP 403 CREDENTIAL_INVALID if missing or expired (PART T2).
 */
export async function requireNurseCredential(req: Request, res: Response, next: NextFunction): Promise<void> {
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
      message: 'Statutory nursing council registration number with a valid future expiration date is required to perform clinical charting actions.',
    });
    return;
  }

  next();
}
