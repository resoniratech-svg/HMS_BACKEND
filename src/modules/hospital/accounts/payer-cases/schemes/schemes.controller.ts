import { Request, Response, NextFunction } from 'express';
import * as schemeService from './schemes.service';
import {
  CreateSchemeCaseSchema,
  ListSchemeCasesQuerySchema,
  SchemePreauthRequestSchema,
  SchemePreauthDecisionSchema,
  SchemeClinicalDocsSchema,
  SchemeDischargeApprovalSchema,
  SchemeSettlementSchema,
  SchemeFollowupSchema,
} from './schemes.schemas';

export async function createSchemeCase(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const body = CreateSchemeCaseSchema.parse(req.body);
    const result = await schemeService.createSchemeCase(hospitalId, body, userId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listSchemeCases(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const query = ListSchemeCasesQuerySchema.parse(req.query);
    const result = await schemeService.listSchemeCases(hospitalId, query);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getSchemeCase(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const id = req.params.id as string;
    const result = await schemeService.getSchemeCaseById(hospitalId, id);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function submitSchemePreauth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const id = req.params.id as string;
    const body = SchemePreauthRequestSchema.parse(req.body);
    const result = await schemeService.submitSchemePreauth(hospitalId, id, body, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function decideSchemePreauth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const id = req.params.id as string;
    const body = SchemePreauthDecisionSchema.parse(req.body);
    const result = await schemeService.decideSchemePreauth(hospitalId, id, body, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function uploadSchemeClinicalDocs(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const id = req.params.id as string;
    const body = SchemeClinicalDocsSchema.parse(req.body);
    const result = await schemeService.uploadSchemeClinicalDocs(hospitalId, id, body, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function approveSchemeDischarge(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const id = req.params.id as string;
    const body = SchemeDischargeApprovalSchema.parse(req.body);
    const result = await schemeService.approveSchemeDischarge(hospitalId, id, body, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function generateSchemeEClaim(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const id = req.params.id as string;
    const result = await schemeService.generateSchemeEClaim(hospitalId, id, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function settleSchemeCase(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const id = req.params.id as string;
    const body = SchemeSettlementSchema.parse(req.body);
    const result = await schemeService.settleSchemeCase(hospitalId, id, body, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function manageFollowups(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const id = req.params.id as string;
    const body = SchemeFollowupSchema.parse(req.body);
    const result = await schemeService.manageFollowups(hospitalId, id, body, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function updateSchemePackage(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const id = req.params.id as string;
    const result = await schemeService.updateSchemePackage(hospitalId, id, req.body, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
