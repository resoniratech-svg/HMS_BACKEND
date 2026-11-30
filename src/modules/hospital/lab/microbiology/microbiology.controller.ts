import { Request, Response, NextFunction } from 'express';
import * as microService from './microbiology.service';

export async function getMicroCases(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const status = req.query.status as string | undefined;
    const cases = await microService.listMicrobiologyCases(hospitalId, status);
    res.json({ success: true, data: cases });
  } catch (error) {
    next(error);
  }
}

export async function getMicroDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const details = await microService.getMicrobiologyDetails(hospitalId, id);
    res.json({ success: true, data: details });
  } catch (error) {
    next(error);
  }
}

export async function postMicroStage(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;
    const stage = req.body.stage || 'gram_stain';
    const finding = req.body.finding || req.body.findings || req.body.result || req.body.interimNotes || req.body.notes || 'Observation noted';
    const isPreliminaryRelease = req.body.isPreliminaryRelease !== undefined
      ? Boolean(req.body.isPreliminaryRelease)
      : Boolean(req.body.interimNotes || req.body.preliminary);

    const report = await microService.recordMicroStage(hospitalId, userId, orderId, {
      stage: stage as any,
      finding,
      isPreliminaryRelease,
    });
    res.json({ success: true, data: report });
  } catch (error) {
    next(error);
  }
}

export async function postMicroOrganism(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;
    const organism = req.body.organism || req.body.organismName || req.body.name;

    if (!organism) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'organism name is required' });
      return;
    }

    const updated = await microService.recordMicroOrganism(hospitalId, userId, orderId, organism);
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function postMicroSensitivity(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;
    const sensitivities = req.body.sensitivities || req.body.sensitivity || req.body.results || req.body.panel;
    const { mdr } = req.body;

    if (!Array.isArray(sensitivities)) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'sensitivities array is required' });
      return;
    }

    const updated = await microService.recordMicroSensitivity(hospitalId, userId, orderId, sensitivities, mdr);
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}
