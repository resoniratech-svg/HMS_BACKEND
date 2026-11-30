import { Request, Response } from 'express';
import * as assessmentsService from './assessments.service';

export async function recordAssessmentHandler(req: Request, res: Response) {
  const user = (req as any).user!;
  const encounterId = req.params.encounterId as string;
  const result = await assessmentsService.recordAssessment(
    user.hospitalId,
    user.sub,
    encounterId,
    req.body,
  );
  return res.status(201).json(result);
}

export async function getAssessmentsHandler(req: Request, res: Response) {
  const user = (req as any).user!;
  const encounterId = req.params.encounterId as string;
  const result = await assessmentsService.getAssessments(user.hospitalId, encounterId);
  return res.status(200).json(result);
}

export async function recordNursingNoteHandler(req: Request, res: Response) {
  const user = (req as any).user!;
  const encounterId = req.params.encounterId as string;
  const result = await assessmentsService.recordNursingNote(
    user.hospitalId,
    user.sub,
    encounterId,
    req.body,
  );
  return res.status(201).json(result);
}
