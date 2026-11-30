import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../db/prisma';

/**
 * Ensures the specified module is enabled in the hospital's subscription package.
 */
export function requireModule(moduleKey: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Hospital context required' });
      return;
    }

    try {
      const hospital = await prisma.hospital.findUnique({
        where: { id: hospitalId },
        select: { enabledModules: true },
      });

      if (!hospital) {
        res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Hospital not found' });
        return;
      }

      if (!hospital.enabledModules.includes(moduleKey)) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: `Module "${moduleKey}" is not included in the hospital package subscription`,
        });
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
