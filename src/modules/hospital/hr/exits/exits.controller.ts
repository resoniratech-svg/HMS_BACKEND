import { Request, Response, NextFunction } from 'express';
import * as service from './exits.service';

function actorOf(req: Request): string {
  return (req as any).user?.sub || (req as any).user?.id || 'system';
}

function hospitalOf(req: Request): string {
  return (req as any).hospitalId;
}

export async function initiateExitHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);

    const result = await service.initiateExit(hospitalId, actorId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function checkResponsibilitiesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const employeeId = String(req.params.id);

    const result = await service.checkOpenResponsibilities(hospitalId, employeeId);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function updateChecklistHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const employeeId = String(req.params.id);

    const result = await service.updateChecklistItem(hospitalId, actorId, employeeId, req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function calculateSettlementHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const employeeId = String(req.params.id);

    const result = await service.calculateSettlement(hospitalId, actorId, employeeId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function settleAndHandoverHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const employeeId = String(req.params.id);

    const result = await service.settleAndHandoverToAccounts(hospitalId, actorId, employeeId, req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function processDeactivationsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const result = await service.processExitDeactivations(hospitalId);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function getExperienceLetterPdfHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const employeeId = String(req.params.id);

    const buffer = await service.generateExperienceLetterPdf(hospitalId, employeeId);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="experience-letter-${employeeId}.pdf"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function getRelievingLetterPdfHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const employeeId = String(req.params.id);

    const buffer = await service.generateRelievingLetterPdf(hospitalId, employeeId);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="relieving-letter-${employeeId}.pdf"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function getExitLetterHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const employeeId = String(req.params.id);
    const letterType = String(req.params.letterType || '').toLowerCase();

    let buffer: Buffer;
    let filename: string;

    if (letterType === 'relieving' || letterType === 'relieving_letter' || letterType === 'relieving-letter') {
      buffer = await service.generateRelievingLetterPdf(hospitalId, employeeId);
      filename = `relieving-letter-${employeeId}.pdf`;
    } else if (letterType === 'experience' || letterType === 'experience_letter' || letterType === 'experience-letter') {
      buffer = await service.generateExperienceLetterPdf(hospitalId, employeeId);
      filename = `experience-letter-${employeeId}.pdf`;
    } else {
      throw Object.assign(
        new Error(`Invalid letterType "${letterType}". Supported values are 'relieving' or 'experience'`),
        { status: 400, code: 'INVALID_LETTER_TYPE' },
      );
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function listExitsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const result = await service.listExits(hospitalId, {
      status: req.query.status as string,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getExitDetailsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const employeeId = String(req.params.id);

    const result = await service.getExitDetails(hospitalId, employeeId);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}
