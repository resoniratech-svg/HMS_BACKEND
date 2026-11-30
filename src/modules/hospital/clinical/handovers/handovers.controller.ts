import { Request, Response } from 'express';
import * as handoverService from './handovers.service';

export async function postCreateHandover(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const handover = await handoverService.createHandover(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: handover });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postAcknowledgeHandover(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const handoverId = req.params.id as string;
    const updated = await handoverService.acknowledgeHandover(
      hospitalId,
      handoverId,
      userId,
      req.body,
    );
    res.json({ success: true, data: updated });
  } catch (error: any) {
    if (error.message === 'HANDOVER_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Handover record not found' });
      return;
    }
    if (error.message === 'HANDOVER_ALREADY_ACKNOWLEDGED') {
      res.status(400).json({ success: false, error: 'Handover has already been acknowledged' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function getIncomingHandovers(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const wardIds = req.query.wardIds
      ? Array.isArray(req.query.wardIds)
        ? (req.query.wardIds as string[])
        : [req.query.wardIds as string]
      : undefined;

    const handovers = await handoverService.listIncomingHandovers(hospitalId, userId, wardIds);
    res.json({ success: true, data: handovers });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postEscalateOverdue(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const result = await handoverService.escalateOverdueHandovers(hospitalId);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
}
