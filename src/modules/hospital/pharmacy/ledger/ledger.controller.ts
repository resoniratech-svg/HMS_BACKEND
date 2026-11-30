import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import * as ledgerService from './ledger.service';
import {
  OpenShiftSchema,
  CloseShiftSchema,
  ShiftHandoverSchema,
  RecordEntrySchema,
} from './ledger.schemas';

export async function openShift(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const input = OpenShiftSchema.parse(req.body);

    const ledger = await ledgerService.openShift(hospitalId, input, actorId);

    res.status(201).json({
      success: true,
      data: ledger,
      message: `Pharmacy counter shift opened (${ledger.shiftName}).`,
    });
  } catch (err) {
    next(err);
  }
}

export async function getCurrentShift(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const counterId = typeof req.query.counterId === 'string' ? req.query.counterId : undefined;

    const live = await ledgerService.getCurrentShift(hospitalId, userId, counterId);

    if (!live) {
      res.json({
        success: true,
        data: null,
        message: 'No open shift drawer found for this pharmacist/counter.',
      });
      return;
    }

    res.json({
      success: true,
      data: live,
    });
  } catch (err) {
    next(err);
  }
}

export async function closeShift(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actor = {
      sub: (req.hospitalUser?.sub ?? req.user?.sub)!,
      role: (req.hospitalUser?.role ?? req.user?.role) ?? 'pharmacist',
      branchId: req.branchId ?? null,
    };
    let ledgerId = req.params.ledgerId as string | undefined;
    if (!ledgerId) {
      ledgerId = req.body?.ledgerId;
    }
    if (!ledgerId) {
      const live = await ledgerService.getCurrentShift(hospitalId, actor.sub);
      if (!live) {
        throw Object.assign(new Error('No active shift ledger found to close'), {
          status: 400,
          code: 'NO_ACTIVE_SHIFT',
        });
      }
      ledgerId = live.ledger.id;
    }
    const input = CloseShiftSchema.parse(req.body);

    const closed = await ledgerService.closeShift(hospitalId, ledgerId, input, actor);

    res.json({
      success: true,
      data: closed,
      message: 'Pharmacy counter shift closed successfully.',
    });
  } catch (err) {
    next(err);
  }
}

export async function handoverShift(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    let ledgerId = req.params.ledgerId as string | undefined;
    if (!ledgerId) {
      ledgerId = req.body?.ledgerId;
    }
    if (!ledgerId) {
      const live = await ledgerService.getCurrentShift(hospitalId, actorId);
      if (live) {
        ledgerId = live.ledger.id;
      } else {
        const latestClosed = await prisma.cashLedger.findFirst({
          where: { hospitalId, userId: actorId, status: 'closed' },
          orderBy: { closedAt: 'desc' },
        });
        if (latestClosed) {
          ledgerId = latestClosed.id;
        } else {
          throw Object.assign(new Error('No active or closed shift ledger found for handover'), {
            status: 400,
            code: 'NO_ACTIVE_SHIFT',
          });
        }
      }
    }
    if (req.body?.nextLedgerId && !/^[0-9a-f-]{36}$/i.test(req.body.nextLedgerId)) {
      delete req.body.nextLedgerId;
    }
    const input = ShiftHandoverSchema.parse(req.body);

    const handover = await ledgerService.handoverShift(hospitalId, ledgerId!, input, actorId);

    res.json({
      success: true,
      data: handover,
      message: 'Pharmacy shift handover completed.',
    });
  } catch (err) {
    next(err);
  }
}

export async function recordEntry(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    let ledgerId = req.params.ledgerId as string | undefined;
    if (!ledgerId) {
      ledgerId = req.body?.ledgerId;
    }
    if (!ledgerId) {
      const live = await ledgerService.getCurrentShift(hospitalId, actorId);
      if (!live) {
        throw Object.assign(new Error('No active shift ledger found for entry'), {
          status: 400,
          code: 'NO_ACTIVE_SHIFT',
        });
      }
      ledgerId = live.ledger.id;
    }
    const input = RecordEntrySchema.parse(req.body);

    const entry = await ledgerService.recordEntry(hospitalId, ledgerId, input, actorId);

    res.status(201).json({
      success: true,
      data: entry,
      message: 'Drawer entry recorded.',
    });
  } catch (err) {
    next(err);
  }
}
