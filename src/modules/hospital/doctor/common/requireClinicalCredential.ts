import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import { hasValidClinicalRegistration } from '../../common/hospitalAuthorize';

/**
 * Middleware that strictly verifies statutory clinical registration before any sign / create action (PART T2).
 * Verifies users.profile.clinical.registration_no and future registration_expiry.
 * Returns HTTP 403 CREDENTIAL_INVALID if missing or expired.
 */
export async function requireClinicalCredential(req: Request, res: Response, next: NextFunction): Promise<void> {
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
      message: 'Statutory medical/nursing council registration number with a valid future expiration date is required to perform clinical write actions.',
    });
    return;
  }

  next();
}
