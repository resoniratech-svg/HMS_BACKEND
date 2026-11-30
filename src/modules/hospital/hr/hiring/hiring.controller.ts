import { Request, Response, NextFunction } from 'express';
import * as service from './hiring.service';

function actorOf(req: Request): string {
  return (req as any).user?.sub || (req as any).user?.id || 'system';
}

function hospitalOf(req: Request): string {
  return (req as any).hospitalId;
}

export async function createJobOpeningHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);

    const result = await service.createJobOpening(hospitalId, actorId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function updateJobOpeningHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const openingId = String(req.params.id);

    const result = await service.updateJobOpening(hospitalId, actorId, openingId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listJobOpeningsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const result = await service.listJobOpenings(hospitalId, (req as any).validatedQuery || req.query);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getJobOpeningByIdHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const openingId = String(req.params.id);

    const result = await service.getJobOpeningById(hospitalId, openingId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function createCandidateHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);

    const result = await service.createCandidate(hospitalId, actorId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function updateCandidateStageHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const candidateId = String(req.params.id);

    const result = await service.updateCandidateStage(hospitalId, actorId, candidateId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function scheduleInterviewHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const candidateId = String(req.params.id);

    const result = await service.scheduleInterview(hospitalId, actorId, candidateId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function submitInterviewFeedbackHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const candidateId = String(req.params.id);

    const result = await service.submitInterviewFeedback(hospitalId, actorId, candidateId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function makeOfferHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const candidateId = String(req.params.id);

    const result = await service.makeOffer(hospitalId, actorId, candidateId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getOfferLetterPdfHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const candidateId = String(req.params.id);

    const buffer = await service.generateOfferLetterPdf(hospitalId, candidateId);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="offer-letter-${candidateId}.pdf"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function getAppointmentLetterPdfHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const candidateId = String(req.params.id);

    const buffer = await service.generateAppointmentLetterPdf(hospitalId, candidateId);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="appointment-letter-${candidateId}.pdf"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function onboardCandidateHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const candidateId = req.params.id || req.body.candidateId;

    const result = await service.onboardCandidate(hospitalId, actorId, {
      ...req.body,
      candidateId,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function listCandidatesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const result = await service.listCandidates(hospitalId, (req as any).validatedQuery || req.query);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getCandidateByIdHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const candidateId = String(req.params.id);

    const result = await service.getCandidateById(hospitalId, candidateId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
