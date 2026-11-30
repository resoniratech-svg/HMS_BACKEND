import { Request, Response } from 'express';
import * as roundsService from './rounds.service';

export async function getWardRounds(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const list = await roundsService.getWardRoundsList(hospitalId, userId);
    res.json({ success: true, data: list });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postCreateRoundNote(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user?.role || 'treating_doctor';
    const result = await roundsService.createRoundNote(hospitalId, userId, userRole, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    if (error.message === 'CREDENTIAL_INVALID') {
      res.status(403).json({
        success: false,
        code: 'CREDENTIAL_INVALID',
        error: 'Statutory medical council registration required to sign round notes',
      });
      return;
    }
    if (error.message === 'ENCOUNTER_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Encounter not found' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postReplyRoundNote(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user?.role || 'primary_consultant';
    const parentNoteId = req.params.id as string;
    const reply = await roundsService.replyToRoundNote(
      hospitalId,
      parentNoteId,
      userId,
      userRole,
      req.body,
    );
    res.status(201).json({ success: true, data: reply });
  } catch (error: any) {
    if (error.message === 'PARENT_NOTE_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Parent round note not found' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}
