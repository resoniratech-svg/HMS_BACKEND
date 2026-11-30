import { Request, Response } from 'express';
import * as cosignService from './cosign.service';

export async function getCosignPendingNotes(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const result = await cosignService.listCosignPendingNotes(hospitalId, userId);
    return res.json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}

export async function postActionCosignNote(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const id = req.params.id as string;
    const result = await cosignService.actionCosignNote(hospitalId, id, userId, req.body);
    return res.json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}
