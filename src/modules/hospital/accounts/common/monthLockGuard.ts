import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';

/**
 * Checks if a given date string or Date falls within a closed financial month.
 */
export async function isMonthClosed(hospitalId: string, targetDate: string | Date): Promise<boolean> {
  const d = new Date(targetDate);
  if (isNaN(d.getTime())) return false;

  // First day of target month (UTC normalized)
  const firstDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

  const closed = await prisma.accountClose.findFirst({
    where: {
      hospitalId,
      month: firstDay,
    },
  });

  return Boolean(closed);
}

/**
 * Express middleware that inspects the request body/query for business date
 * and asserts that the fiscal month is not closed.
 * If closed, halts execution with HTTP 409 MONTH_CLOSED.
 */
export function monthLockGuard(dateExtractor?: (req: Request) => string | Date | undefined) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!hospitalId) {
      next();
      return;
    }

    try {
      let targetDate: string | Date | undefined;
      if (dateExtractor) {
        targetDate = dateExtractor(req);
      } else {
        targetDate =
          req.body?.businessDate ||
          req.body?.date ||
          req.body?.paidOn ||
          req.body?.txnDate ||
          req.query?.date ||
          req.query?.month ||
          new Date();
      }

      if (targetDate) {
        const closed = await isMonthClosed(hospitalId, targetDate);
        if (closed) {
          res.status(409).json({
            success: false,
            code: 'MONTH_CLOSED',
            message: 'Financial transactions dated in a closed fiscal month cannot be created or modified. Use a reversing entry in an open month.',
          });
          return;
        }
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
