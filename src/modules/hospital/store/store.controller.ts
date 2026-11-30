import { Request, Response, NextFunction } from 'express';
import * as storeService from './store.service';

// ─── ITEMS ──────────────────────────────────────────────────────────────────

export async function createItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const item = await storeService.createItem(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
}

export async function getItems(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await storeService.getItems(hospitalId, req.query as any);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const item = await storeService.getItem(hospitalId, req.params.id as string);
    res.json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
}

export async function updateItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const item = await storeService.updateItem(hospitalId, req.params.id as string, req.body, actorId);
    res.json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
}

export async function exportItems(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const buffer = await storeService.exportItems(hospitalId);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="store-items.xlsx"');
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

// ─── SUPPLIERS ──────────────────────────────────────────────────────────────

export async function createSupplier(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const supplier = await storeService.createSupplier(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: supplier });
  } catch (err) {
    next(err);
  }
}

export async function getSuppliers(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await storeService.getSuppliers(hospitalId, req.query as any);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getSupplier(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const supplier = await storeService.getSupplier(hospitalId, req.params.id as string);
    res.json({ success: true, data: supplier });
  } catch (err) {
    next(err);
  }
}

export async function updateSupplier(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const supplier = await storeService.updateSupplier(hospitalId, req.params.id as string, req.body, actorId);
    res.json({ success: true, data: supplier });
  } catch (err) {
    next(err);
  }
}

// ─── REQUISITIONS ───────────────────────────────────────────────────────────

export async function createRequisition(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const branchId = req.branchId ?? req.body.branchId;
    const doc = await storeService.createRequisition(hospitalId, { ...req.body, branchId }, actorId);
    res.status(201).json({ success: true, data: doc });
  } catch (err) {
    next(err);
  }
}

export async function submitRequisition(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const doc = await storeService.submitRequisition(hospitalId, req.params.id as string, actorId);
    res.json({ success: true, data: doc });
  } catch (err) {
    next(err);
  }
}

export async function approveRequisition(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const doc = await storeService.approveRequisition(hospitalId, req.params.id as string, actorId);
    res.json({ success: true, data: doc });
  } catch (err) {
    next(err);
  }
}

export async function rejectRequisition(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const doc = await storeService.rejectRequisition(hospitalId, req.params.id as string, actorId, req.body.reason);
    res.json({ success: true, data: doc });
  } catch (err) {
    next(err);
  }
}

// ─── PURCHASE ORDERS (PO) ───────────────────────────────────────────────────

export async function createPurchaseOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const branchId = req.branchId ?? req.body.branchId;
    const po = await storeService.createPurchaseOrder(hospitalId, { ...req.body, branchId }, actorId);
    res.status(201).json({ success: true, data: po });
  } catch (err) {
    next(err);
  }
}

export async function submitPurchaseOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const po = await storeService.submitPurchaseOrder(hospitalId, req.params.id as string, actorId);
    res.json({ success: true, data: po });
  } catch (err) {
    next(err);
  }
}

export async function approvePurchaseOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const po = await storeService.approvePurchaseOrder(hospitalId, req.params.id as string, actorId);
    res.json({ success: true, data: po });
  } catch (err) {
    next(err);
  }
}

export async function sendPurchaseOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const po = await storeService.sendPurchaseOrder(hospitalId, req.params.id as string, actorId, req.body.email);
    res.json({ success: true, data: po });
  } catch (err) {
    next(err);
  }
}

export async function printPurchaseOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const format = (req.query.format as string)?.toLowerCase();
    const wantsHtml = format === 'html' || req.headers.accept?.includes('text/html');

    if (wantsHtml) {
      const html = await storeService.renderPurchaseOrderHtml(hospitalId, id);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(html);
      return;
    }

    const buffer = await storeService.printPurchaseOrder(hospitalId, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="PO-${id}.pdf"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

// ─── GOODS RECEIVED NOTE (GRN) ──────────────────────────────────────────────

export async function createGrn(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const branchId = req.branchId ?? req.body.branchId;
    const grn = await storeService.createGrn(hospitalId, { ...req.body, branchId }, actorId);
    res.status(201).json({ success: true, data: grn });
  } catch (err) {
    next(err);
  }
}

export async function printGrn(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const buffer = await storeService.printGrn(hospitalId, req.params.id as string);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="GRN-${req.params.id}.pdf"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

// ─── STOCK ISSUES ───────────────────────────────────────────────────────────

export async function createIssue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const branchId = req.branchId ?? req.body.branchId;
    const issue = await storeService.createIssue(hospitalId, { ...req.body, branchId }, actorId);
    res.status(201).json({ success: true, data: issue });
  } catch (err) {
    next(err);
  }
}

// ─── STOCK RETURNS ──────────────────────────────────────────────────────────

export async function createReturn(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const branchId = req.branchId ?? req.body.branchId;
    const retDoc = await storeService.createReturn(hospitalId, { ...req.body, branchId }, actorId);
    res.status(201).json({ success: true, data: retDoc });
  } catch (err) {
    next(err);
  }
}

// ─── STOCK ADJUSTMENTS ──────────────────────────────────────────────────────

export async function createAdjustment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const branchId = req.branchId ?? req.body.branchId;
    const adj = await storeService.createAdjustment(hospitalId, { ...req.body, branchId }, actorId);
    res.status(201).json({ success: true, data: adj });
  } catch (err) {
    next(err);
  }
}

// ─── INTER-STORE TRANSFERS ──────────────────────────────────────────────────

export async function createTransfer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const branchId = req.branchId ?? req.body.branchId;
    const trf = await storeService.createTransfer(hospitalId, { ...req.body, branchId }, actorId);
    res.status(201).json({ success: true, data: trf });
  } catch (err) {
    next(err);
  }
}

// ─── STOCK PHYSICAL AUDIT ───────────────────────────────────────────────────

export async function createStockAudit(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const branchId = req.branchId ?? req.body.branchId;
    const auditDoc = await storeService.createStockAudit(hospitalId, { ...req.body, branchId }, actorId);
    res.status(201).json({ success: true, data: auditDoc });
  } catch (err) {
    next(err);
  }
}

// ─── STOCK DOCUMENTS LIST & GET ─────────────────────────────────────────────

export async function getStockDocuments(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const branchId = req.branchId ?? (req.query.branchId as string | undefined);
    const result = await storeService.getStockDocuments(hospitalId, {
      ...(req.query as any),
      branchId,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getStockDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const doc = await storeService.getStockDocument(hospitalId, req.params.id as string);
    res.json({ success: true, data: doc });
  } catch (err) {
    next(err);
  }
}

// ─── STOCK BALANCES, ALERTS & VALUATION ─────────────────────────────────────

export async function getStockBalances(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await storeService.getStockBalances(hospitalId, req.query as any);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function exportStockBalances(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const buffer = await storeService.exportStockBalances(hospitalId);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="stock-balances.xlsx"');
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function getReorderAlerts(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const alerts = await storeService.getReorderAlerts(hospitalId);
    res.json({ success: true, data: alerts });
  } catch (err) {
    next(err);
  }
}

export async function getNearExpiryBatches(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const days = req.query.days ? parseInt(req.query.days as string, 10) : 60;
    const batches = await storeService.getNearExpiryBatches(hospitalId, days);
    res.json({ success: true, data: batches });
  } catch (err) {
    next(err);
  }
}

export async function getInventoryValuation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const valuation = await storeService.getInventoryValuation(hospitalId);
    res.json({ success: true, data: valuation });
  } catch (err) {
    next(err);
  }
}
