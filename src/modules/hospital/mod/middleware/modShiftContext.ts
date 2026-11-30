import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import { Prisma, ModShift } from '@prisma/client';
import { getNextSequenceNumber } from '../../common/numbering';

declare global {
  namespace Express {
    interface Request {
      modShift?: ModShift | null;
      isModOnDuty?: boolean;
    }
  }
}

/**
 * Loads or opens the active mod_shifts row for the authenticated user if on duty.
 * Sets req.isModOnDuty and req.modShift.
 */
export async function modShiftContext(req: Request, res: Response, next: NextFunction): Promise<void> {
  const userId = req.hospitalUser?.sub ?? req.user?.sub;
  const hospitalId = req.hospitalId ?? req.user?.hospitalId;
  const branchId = req.branchId ?? req.hospitalUser?.branchId ?? null;

  if (!userId || !hospitalId) {
    res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
    return;
  }

  const now = new Date();

  try {
    // 1. Check if user has an active published, non-absent duty_roster row with area_type = 'mod' (branch-aware)
    const rosterWhere: any = {
      hospitalId,
      userId,
      areaType: 'mod',
      status: 'published',
      absent: false,
      startsAt: { lte: now },
      endsAt: { gte: now },
    };

    if (branchId) {
      rosterWhere.OR = [
        { areaIds: { has: branchId } },
        { wardIds: { has: branchId } },
        { areaIds: { isEmpty: true } },
      ];
    }

    const roster = await prisma.dutyRoster.findFirst({
      where: rosterWhere,
      orderBy: { startsAt: 'desc' },
    });

    if (roster) {
      // Find or open mod_shifts row for this roster
      let shift = await prisma.modShift.findFirst({
        where: {
          hospitalId,
          rosterId: roster.id,
        },
      });

      if (!shift) {
        // Generate atomic shift number
        const shiftNo = await getNextSequenceNumber(hospitalId, 'mod_shift');
        shift = await prisma.modShift.create({
          data: {
            hospitalId,
            branchId: branchId || (roster.areaIds && roster.areaIds.length > 0 ? roster.areaIds[0] : null),
            shiftNo,
            shiftDate: roster.dutyDate,
            shiftName: roster.shiftName,
            modUserId: userId,
            rosterId: roster.id,
            startsAt: roster.startsAt,
            endsAt: roster.endsAt,
            status: 'open',
          },
        });
      }

      req.modShift = shift;
      req.isModOnDuty = true;
      next();
      return;
    }

    // 2. Check if user is appointed as an acting MOD
    const actingShift = await prisma.modShift.findFirst({
      where: {
        hospitalId,
        modUserId: userId,
        status: { in: ['open', 'acknowledged'] },
        startsAt: { lte: now },
        endsAt: { gte: now },
        acting: { not: Prisma.DbNull },
      },
      orderBy: { startsAt: 'desc' },
    });

    if (actingShift) {
      req.modShift = actingShift;
      req.isModOnDuty = true;
      next();
      return;
    }

    // 3. User is not on duty as MOD; check if there is any active shift in the branch for read-only reference
    const currentShift = await prisma.modShift.findFirst({
      where: {
        hospitalId,
        status: { in: ['open', 'acknowledged'] },
        startsAt: { lte: now },
        endsAt: { gte: now },
      },
      orderBy: { startsAt: 'desc' },
    });

    req.modShift = currentShift ?? null;
    req.isModOnDuty = false;
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Middleware enforcing that the action requires being the active MOD on duty (or acting MOD).
 */
export function requireModOnDuty(req: Request, res: Response, next: NextFunction): void {
  if (!req.isModOnDuty) {
    res.status(403).json({
      success: false,
      code: 'NOT_MOD_ON_DUTY',
      message: 'This action requires the user to be the active Manager on Duty on shift (or an appointed acting MOD).',
    });
    return;
  }
  next();
}
