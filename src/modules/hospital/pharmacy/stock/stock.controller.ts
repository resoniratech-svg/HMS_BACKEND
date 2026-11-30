import { Request, Response, NextFunction } from 'express';
import * as stockService from './stock.service';
import * as formularyService from './formulary.service';
import { getLiveStockForDoctorsCore } from '../../core/stock/stock.service';
import { StockQuerySchema, TransferStockSchema, FormularyCreateSchema, FormularyUpdateSchema } from './stock.schemas';

export async function listStock(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const parsed = StockQuerySchema.parse(req.query);

    const storeId = parsed.store || parsed.store_id || parsed.storeId || req.storeId || undefined;

    const result = await stockService.listPharmacyStock(hospitalId, {
      storeId,
      filter: parsed.filter,
      schedule: parsed.schedule,
      manufacturer: parsed.manufacturer,
      search: parsed.search,
      page: parsed.page,
      limit: parsed.limit,
    });

    res.json({
      success: true,
      data: result.items,
      pagination: result.pagination,
    });
  } catch (err) {
    next(err);
  }
}

export async function getItemBatches(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const { itemId } = req.params;
    const storeId = (typeof req.query.store === 'string' ? req.query.store : undefined) || req.storeId || undefined;

    const batches = await stockService.getItemBatches(hospitalId, itemId as string, storeId);

    res.json({
      success: true,
      data: batches,
    });
  } catch (err) {
    next(err);
  }
}

export async function getLiveStock(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const drugCode = (req.query.drugCode ?? req.query.drug_code ?? req.query.code) as string | undefined;
    const composition = (req.query.composition ?? req.query.q) as string | undefined;

    const result = await getLiveStockForDoctorsCore(hospitalId, { drugCode, composition });
    res.json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function transferStock(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const input = TransferStockSchema.parse(req.body);

    const doc = await stockService.transferStock(hospitalId, input, actorId);

    res.status(201).json({
      success: true,
      data: doc,
      message: 'Stock transfer dispatched. Awaiting destination receipt.',
    });
  } catch (err) {
    next(err);
  }
}

export async function receiveStockTransfer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const { docId } = req.params;

    const doc = await stockService.receiveStockTransfer(hospitalId, docId as string, actorId);

    res.json({
      success: true,
      data: doc,
      message: 'Stock transfer received and added to store balance.',
    });
  } catch (err) {
    next(err);
  }
}

// ─── Formulary Endpoints ───────────────────────────────────────────────────

export async function getFormulary(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const { search, schedule, highAlert, controlled, otcAllowed, status, page, limit } = req.query;

    const result = await formularyService.getFormulary(hospitalId, {
      search: typeof search === 'string' ? search : undefined,
      schedule: typeof schedule === 'string' ? schedule : undefined,
      highAlert: highAlert !== undefined ? highAlert === 'true' : undefined,
      controlled: controlled !== undefined ? controlled === 'true' : undefined,
      otcAllowed: otcAllowed !== undefined ? otcAllowed === 'true' : undefined,
      status: typeof status === 'string' ? status : undefined,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 50,
    });

    res.json({
      success: true,
      data: result.items,
      pagination: result.pagination,
    });
  } catch (err) {
    next(err);
  }
}

export async function addToFormulary(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const input = FormularyCreateSchema.parse(req.body);

    const item = await formularyService.addToFormulary(hospitalId, input, actorId);

    res.status(201).json({
      success: true,
      data: item,
      message: 'Drug added to hospital formulary.',
    });
  } catch (err) {
    next(err);
  }
}

export async function updateFormularyItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const { itemId } = req.params;
    const input = FormularyUpdateSchema.parse(req.body);

    const updated = await formularyService.updateFormularyItem(hospitalId, itemId as string, input, actorId);

    res.json({
      success: true,
      data: updated,
      message: 'Formulary drug updated.',
    });
  } catch (err) {
    next(err);
  }
}

export async function listTransfers(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const storeId = (typeof req.query.store === 'string' ? req.query.store : undefined) ||
                    (typeof req.query.storeId === 'string' ? req.query.storeId : undefined) ||
                    req.storeId || undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const page = typeof req.query.page === 'string' ? parseInt(req.query.page, 10) : 1;
    const limit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 50;

    const result = await stockService.listStockTransfers(hospitalId, { storeId, status, page, limit });

    res.json({
      success: true,
      data: result.transfers,
      pagination: result.pagination,
    });
  } catch (err) {
    next(err);
  }
}

export async function createStockAdjustment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actor = {
      sub: (req.hospitalUser?.sub ?? req.user?.sub)!,
      role: (req.hospitalUser?.role ?? req.user?.role)!,
      extraAccess: (req.hospitalUser as any)?.extraAccess,
    };
    const input = req.body;

    const data = await stockService.createPharmacyStockAdjustment(hospitalId, input, actor);
    res.status(201).json({
      success: true,
      data,
      message: 'Stock adjustment recorded successfully.',
    });
  } catch (err) {
    next(err);
  }
}

export async function listStockAdjustments(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const storeId =
      (typeof req.query.store === 'string' ? req.query.store : undefined) ||
      (typeof req.query.storeId === 'string' ? req.query.storeId : undefined) ||
      req.storeId ||
      undefined;
    const page = typeof req.query.page === 'string' ? parseInt(req.query.page, 10) : 1;
    const limit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 50;

    const result = await stockService.listPharmacyStockAdjustments(hospitalId, { storeId, page, limit });
    res.json({
      success: true,
      data: result.adjustments,
      pagination: result.pagination,
    });
  } catch (err) {
    next(err);
  }
}

export async function getAuditSheet(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const storeId =
      (typeof req.query.store === 'string' ? req.query.store : undefined) ||
      (typeof req.query.storeId === 'string' ? req.query.storeId : undefined) ||
      req.storeId;

    if (!storeId) {
      res.status(400).json({ success: false, code: 'STORE_REQUIRED', message: 'storeId is required' });
      return;
    }

    const data = await stockService.generateStockAuditSheet(hospitalId, storeId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

