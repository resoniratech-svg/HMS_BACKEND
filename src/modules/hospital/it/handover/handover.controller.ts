import { Request, Response } from 'express';
import * as handoverService from './handover.service';

export async function getDraft(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;

  const result = await handoverService.getHandoverDraft(hospitalId, actorId);
  res.json({ success: true, data: result });
}

export async function submitHandover(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;

  const result = await handoverService.submitHandover(hospitalId, actorId, {
    toUserId: req.body.toUserId,
    shiftName: req.body.shiftName,
    notes: req.body.notes,
    watchItems: req.body.watchItems,
  });

  res.status(201).json({ success: true, data: result });
}

export async function acknowledgeHandover(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const handoverId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;

  const result = await handoverService.acknowledgeHandover(
    hospitalId,
    handoverId,
    actorId,
    req.body.note,
  );

  res.json({ success: true, data: result });
}

export async function listHandovers(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const page = req.query.page ? Number(req.query.page) : 1;
  const limit = req.query.limit ? Number(req.query.limit) : 20;

  const result = await handoverService.listHandovers(hospitalId, page, limit);
  res.json({ success: true, ...result });
}

export async function getHandoverById(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const handoverId = req.params.id as string;

  const result = await handoverService.getHandoverById(hospitalId, handoverId);
  res.json({ success: true, data: result });
}

