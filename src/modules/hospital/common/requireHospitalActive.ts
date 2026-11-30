import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../db/prisma';

/**
 * Checks that the hospital is not suspended or terminated (PART T2).
 * If terminated: all requests return 403 HOSPITAL_TERMINATED.
 * If suspended: only Auth and Subscription & Support routes are allowed;
 * all other admin endpoints return 403 HOSPITAL_SUSPENDED.
 */
export async function requireHospitalActive(req: Request, res: Response, next: NextFunction): Promise<void> {
  const hospitalId = req.hospitalId ?? req.user?.hospitalId;
  if (!hospitalId) {
    next();
    return;
  }

  const hospital = await prisma.hospital.findUnique({
    where: { id: hospitalId },
    select: { status: true },
  });

  if (!hospital) {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Hospital tenant not found' });
    return;
  }

  if (hospital.status === 'terminated') {
    res.status(403).json({
      success: false,
      code: 'HOSPITAL_TERMINATED',
      message: 'This hospital account has been terminated.',
    });
    return;
  }

  if (hospital.status === 'suspended') {
    // Exempt Auth, Subscription, and Support endpoints from suspension lockout
    const fullPath = (req.originalUrl || (req.baseUrl || '') + (req.path || '')).split('?')[0];
    const exemptPaths = ['/auth', '/subscription', '/support'];
    const isExempt = exemptPaths.some((p) => fullPath.includes(p));
    
    // PART T2: In suspended hospitals, clinical, emergency pharmacy, MOD (patient-safety operations), and IT operational support continue
    const isClinicalRoute =
      fullPath.includes('/doctor') ||
      fullPath.includes('/clinical') ||
      fullPath.includes('/nurse') ||
      fullPath.includes('/pharmacy') ||
      fullPath.includes('/mod');

    const isItSupportRoute =
      fullPath.includes('/it/devices') ||
      fullPath.includes('/it/users') ||
      fullPath.includes('/it/access') ||
      fullPath.includes('/it/integrations') ||
      fullPath.includes('/it/security-watch') ||
      fullPath.includes('/it/downtime');

    if (!isExempt && !isClinicalRoute && !isItSupportRoute) {
      res.status(403).json({
        success: false,
        code: 'HOSPITAL_SUSPENDED',
        message: 'Hospital subscription is suspended. Administrative operations are locked until payment is resolved.',
      });
      return;
    }

    if (isClinicalRoute) {
      // Mark request context so clinical middleware/controllers can verify patient admission status if needed
      (req as any).hospitalSuspended = true;
    }
  }

  next();
}
