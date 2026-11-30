import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import * as queueService from './queue.service';
import {
  LiveBoardQuerySchema,
  PublicDisplayQuerySchema,
} from './queue.schemas';

export async function issueWalkin(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const result = await queueService.issueWalkinToken(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function callNext(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const { doctorId, counterRoom } = req.body;
    const result = await queueService.callNext(hospitalId, doctorId, counterRoom, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recall(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const id = req.params.id as string;
    const result = await queueService.recallPatient(hospitalId, id, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function hold(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const id = req.params.id as string;
    const { reason } = req.body;
    const result = await queueService.holdPatient(hospitalId, id, reason, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function resume(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const id = req.params.id as string;
    const result = await queueService.resumePatient(hospitalId, id, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function skip(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const id = req.params.id as string;
    const result = await queueService.skipPatient(hospitalId, id, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function startConsult(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const id = req.params.id as string;
    const result = await queueService.startConsult(hospitalId, id, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function completeConsult(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const id = req.params.id as string;
    const result = await queueService.completeConsult(hospitalId, id, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getLiveBoard(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const parsed = LiveBoardQuerySchema.parse(req.query);
    const result = await queueService.getLiveBoard(hospitalId, parsed);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getPublicDisplay(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Allows hospitalId from context, query, x-hospital-id header, or Bearer token for public TV screens
    let hospitalId =
      req.hospitalId ||
      (req.query.hospitalId as string) ||
      (req.headers['x-hospital-id'] as string);

    if (!hospitalId && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      try {
        const decoded = jwt.decode(req.headers.authorization.slice(7)) as any;
        if (decoded?.hospitalId) {
          hospitalId = decoded.hospitalId;
        }
      } catch {
        // ignore token decode errors for public route
      }
    }

    if (!hospitalId) {
      res.status(400).json({ success: false, code: 'HOSPITAL_REQUIRED', message: 'Hospital context required' });
      return;
    }
    const parsed = PublicDisplayQuerySchema.parse(req.query);
    const result = await queueService.getPublicDisplayFeed(hospitalId, parsed);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
