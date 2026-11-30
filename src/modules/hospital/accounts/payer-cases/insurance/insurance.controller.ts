import { Request, Response, NextFunction } from 'express';
import * as service from './insurance.service';
import { compileClaimPackPdf } from '../common/claimPack.service';

function getActorContext(req: Request): service.ActorContext {
  const user = (req.hospitalUser || req.user) as any;
  return {
    sub: user?.sub || '',
    role: user?.role || '',
    subRole: user?.subRole,
    branchId: user?.branchId || null,
  };
}

export async function createInsuranceCase(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const result = await service.createInsuranceCase(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listInsuranceCases(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await service.listInsuranceCases(hospitalId, req.query as any);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getInsuranceCaseById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const result = await service.getInsuranceCaseById(hospitalId, id);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function checkEligibility(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const result = await service.checkEligibility(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function requestPreauth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const result = await service.requestPreauth(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordPreauthDecision(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const result = await service.recordPreauthDecision(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function requestEnhancement(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const result = await service.requestEnhancement(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordEnhancementDecision(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const result = await service.recordEnhancementDecision(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordPayerQuery(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const result = await service.recordPayerQuery(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function respondToPayerQuery(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const result = await service.respondToPayerQuery(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function approveDischarge(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const result = await service.approveDischarge(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getClaimPack(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const pdfBuffer = await compileClaimPackPdf(hospitalId, id);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="ClaimPack_${id}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}

export async function recordClaimDispatch(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const result = await service.recordClaimDispatch(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordSettlement(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const result = await service.recordSettlement(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function requestPayerWriteOff(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const actor = getActorContext(req);
    const result = await service.requestPayerWriteOff(hospitalId, id, req.body, actor);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
