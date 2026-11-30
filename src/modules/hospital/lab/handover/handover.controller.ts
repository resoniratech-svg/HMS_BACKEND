import { Request, Response, NextFunction } from 'express';
import * as handoverService from './handover.service';

export async function getHandoverDraft(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const draft = await handoverService.generateHandoverDraft(hospitalId);
    res.json({ success: true, data: draft });
  } catch (error) {
    next(error);
  }
}

export async function postLabHandover(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const { shiftName, shiftDate, toUserId, outgoingNotes, equipmentNotes, includedSections } = req.body;

    if (!shiftName || !outgoingNotes) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'shiftName and outgoingNotes are required',
      });
      return;
    }

    const handover = await handoverService.createLabHandover(hospitalId, userId, {
      shiftName,
      shiftDate: shiftDate ? new Date(shiftDate) : undefined,
      toUserId,
      outgoingNotes,
      equipmentNotes,
      includedSections,
    });

    res.status(201).json({ success: true, data: handover });
  } catch (error) {
    next(error);
  }
}

export async function getLabHandovers(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const { shiftDate, status } = req.query;

    const list = await handoverService.listLabHandovers(hospitalId, {
      shiftDate: shiftDate ? new Date(String(shiftDate)) : undefined,
      status: status ? String(status) : undefined,
    });

    res.json({ success: true, data: list });
  } catch (error) {
    next(error);
  }
}

export async function getLabHandoverById(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;

    const handover = await handoverService.getLabHandoverById(hospitalId, id);
    res.json({ success: true, data: handover });
  } catch (error) {
    next(error);
  }
}

export async function postAcknowledgeHandover(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;
    const { notes } = req.body;

    const updated = await handoverService.acknowledgeLabHandover(hospitalId, userId, id, notes);
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}
