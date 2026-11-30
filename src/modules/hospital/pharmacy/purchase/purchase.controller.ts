import { Request, Response, NextFunction } from 'express';
import * as purchaseService from './purchase.service';
import { CreatePurchaseRequestSchema, CreateGrnSchema } from './purchase.schemas';

export async function createPurchaseRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const input = CreatePurchaseRequestSchema.parse(req.body);

    const doc = await purchaseService.createPurchaseRequest(hospitalId, input, actorId);

    res.status(201).json({
      success: true,
      data: doc,
      message: 'Purchase request created and submitted.',
    });
  } catch (err) {
    next(err);
  }
}

export async function listPurchaseRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const { status } = req.query;

    const list = await purchaseService.listPurchaseRequests(
      hospitalId,
      typeof status === 'string' ? status : undefined,
    );

    res.json({
      success: true,
      data: list,
    });
  } catch (err) {
    next(err);
  }
}

export async function listOpenPurchaseOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const list = await purchaseService.listOpenPurchaseOrders(hospitalId);

    res.json({
      success: true,
      data: list,
    });
  } catch (err) {
    next(err);
  }
}

export async function postGrn(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const input = CreateGrnSchema.parse(req.body);

    const result = await purchaseService.postGrn(hospitalId, input, actorId);

    res.status(201).json({
      success: true,
      data: result.grn,
      warnings: result.warnings,
      message: 'Goods Receipt Note (GRN) posted. Stock inward recorded.',
    });
  } catch (err) {
    next(err);
  }
}

export async function printGrn(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const { docId } = req.params;

    const pdfBuffer = await purchaseService.printGrn(hospitalId, docId as string);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="grn-${docId}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}

export async function listGrns(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const limit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 50;

    const list = await purchaseService.listGrns(hospitalId, status, limit);

    res.json({
      success: true,
      data: list,
    });
  } catch (err) {
    next(err);
  }
}

export async function getGrn(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const { docId } = req.params;

    const grn = await purchaseService.getGrn(hospitalId, docId as string);

    res.json({
      success: true,
      data: grn,
    });
  } catch (err) {
    next(err);
  }
}

export async function printGrnBarcodes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const { docId } = req.params;

    const pdfBuffer = await purchaseService.printGrnBarcodes(hospitalId, docId as string);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="grn-barcodes-${docId}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}
