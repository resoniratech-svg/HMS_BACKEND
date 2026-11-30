import { Request, Response } from 'express';
import * as handoverService from './handover.service';

export async function getDraftHandoverHandler(req: Request, res: Response) {
  const user = ((req as any).hospitalUser ?? (req as any).user)!;
  const shiftName = req.query.shift as string | undefined;
  const result = await handoverService.getDraftHandover((req.hospitalId ?? user.hospitalId), user.sub, shiftName);
  return res.status(200).json(result);
}

export async function createHandoverHandler(req: Request, res: Response) {
  const user = ((req as any).hospitalUser ?? (req as any).user)!;
  const result = await handoverService.createHandover((req.hospitalId ?? user.hospitalId), user.sub, req.body);
  return res.status(201).json(result);
}

export async function getPendingHandoversHandler(req: Request, res: Response) {
  const user = ((req as any).hospitalUser ?? (req as any).user)!;
  const result = await handoverService.getPendingHandovers((req.hospitalId ?? user.hospitalId), user.sub);
  return res.status(200).json(result);
}

export async function acknowledgeHandoverHandler(req: Request, res: Response) {
  const user = ((req as any).hospitalUser ?? (req as any).user)!;
  const handoverId = req.params.handoverId as string;
  const result = await handoverService.acknowledgeHandover((req.hospitalId ?? user.hospitalId), user.sub, handoverId, req.body);
  return res.status(200).json(result);
}

export async function closeShiftHandler(req: Request, res: Response) {
  const user = ((req as any).hospitalUser ?? (req as any).user)!;
  const result = await handoverService.closeShift((req.hospitalId ?? user.hospitalId), user.sub, req.body);
  return res.status(200).json(result);
}
