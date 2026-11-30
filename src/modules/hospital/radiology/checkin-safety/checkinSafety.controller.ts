import { Request, Response, NextFunction } from 'express';
import * as safetyService from './checkinSafety.service';

export async function checkIn(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const id = String(req.params.id);
    const checkedIn = await safetyService.checkInPatient(hospitalId, userId, id, req.body);
    res.json({ success: true, data: checkedIn });
  } catch (err) {
    next(err);
  }
}

export async function getSafetyChecklist(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = String(req.params.id);
    const checklist = await safetyService.getSafetyChecklist(hospitalId, id);
    res.json({ success: true, data: checklist });
  } catch (err) {
    next(err);
  }
}

export async function submitSafety(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const id = String(req.params.id);
    const result = await safetyService.submitSafetyScreening(hospitalId, userId, id, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postSafetyDecision(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const id = String(req.params.id);
    const decision = await safetyService.recordSafetyDecision(hospitalId, userId, id, req.body);
    res.json({ success: true, data: decision });
  } catch (err) {
    next(err);
  }
}

export async function postConsent(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const id = String(req.params.id);
    const consent = await safetyService.uploadConsent(hospitalId, userId, id, req.body);
    res.json({ success: true, data: consent });
  } catch (err) {
    next(err);
  }
}

export async function postProtocol(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const id = String(req.params.id);
    const protocolled = await safetyService.setStudyProtocol(hospitalId, userId, id, req.body);
    res.json({ success: true, data: protocolled });
  } catch (err) {
    next(err);
  }
}
