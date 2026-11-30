import { Request, Response, NextFunction } from 'express';
import * as roundsService from './rounds.service';
import {
  listRoundsQuerySchema,
  startRoundSchema,
  recordCheckpointSchema,
  createRoundIssueTaskSchema,
  completeRoundSchema,
} from './rounds.schemas';

export async function listRounds(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const query = listRoundsQuerySchema.parse(req.query);

    const data = await roundsService.listRounds(hospitalId, query, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getRoundDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const roundId = req.params.roundId as string;

    const data = await roundsService.getRoundById(hospitalId, roundId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function startRound(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const branchId = (req as any).branchId;
    const modShiftId = (req as any).modShift?.id ?? null;

    const input = startRoundSchema.parse(req.body);
    const data = await roundsService.startRound(
      hospitalId,
      input,
      { userId, modShiftId, branchId },
    );
    res.json({ success: true, data, message: 'Physical round started successfully' });
  } catch (error) {
    next(error);
  }
}

export async function recordCheckpoint(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const roundId = req.params.roundId as string;

    const input = recordCheckpointSchema.parse(req.body);
    const data = await roundsService.recordCheckpoint(
      hospitalId,
      roundId,
      input,
      { userId },
    );
    res.json({ success: true, data, message: 'Round checkpoint recorded successfully' });
  } catch (error) {
    next(error);
  }
}

export async function createRoundIssueTask(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const branchId = (req as any).branchId;
    const modShiftId = (req as any).modShift?.id ?? null;
    const roundId = req.params.roundId as string;

    const input = createRoundIssueTaskSchema.parse(req.body);
    const data = await roundsService.createRoundIssueTask(
      hospitalId,
      roundId,
      input,
      { userId, branchId, modShiftId },
    );
    res.json({ success: true, data, message: 'Round issue task created successfully' });
  } catch (error) {
    next(error);
  }
}

export async function completeRound(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const roundId = req.params.roundId as string;

    const input = completeRoundSchema.parse(req.body);
    const data = await roundsService.completeRound(
      hospitalId,
      roundId,
      input,
      { userId },
    );
    res.json({ success: true, data, message: 'Physical round completed successfully' });
  } catch (error) {
    next(error);
  }
}
