import { Request, Response, NextFunction } from 'express';
import * as pricingService from './pricing.service';

function param(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? val[0] : (val ?? '');
}

export async function listPriceItems(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = {
      priceType: req.query.priceType as string | undefined,
      search: req.query.search as string | undefined,
      departmentId: req.query.departmentId as string | undefined,
      doctorUserId: req.query.doctorUserId as string | undefined,
      partyId: req.query.partyId as string | undefined,
      bedTypeCode: req.query.bedTypeCode as string | undefined,
      effectiveDate: req.query.effectiveDate as string | undefined,
      status: req.query.status as string | undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    };
    const result = await pricingService.listPriceItems(hospitalId, query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getPriceItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const item = await pricingService.getPriceItemById(hospitalId, param(req, 'id'));
    res.json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
}

export async function createPriceItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const item = await pricingService.createPriceItem(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
}

export async function createPriceVersion(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const version = await pricingService.createPriceVersion(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: version });
  } catch (err) {
    next(err);
  }
}

export async function updatePriceItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const item = await pricingService.updatePriceItem(hospitalId, param(req, 'id'), req.body, actorId);
    res.json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
}

export async function listPriceVersions(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = {
      itemCode: String(req.query.itemCode ?? ''),
      partyId: req.query.partyId as string | undefined,
      doctorUserId: req.query.doctorUserId as string | undefined,
    };
    const versions = await pricingService.listPriceVersions(hospitalId, query);
    res.json({ success: true, data: versions });
  } catch (err) {
    next(err);
  }
}

export async function exportPriceCatalog(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const buffer = await pricingService.exportPriceCatalogToExcel(hospitalId, req.query);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="price-catalog-${Date.now()}.xlsx"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function getPriceImportTemplate(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const buffer = await pricingService.getPriceImportTemplate();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="price-import-template.xlsx"');
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function importPriceItems(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    if (!req.file?.buffer) {
      res.status(400).json({ success: false, code: 'FILE_REQUIRED', message: 'Excel file is required' });
      return;
    }
    const result = await pricingService.importPriceItems(hospitalId, req.file.buffer, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function confirmImportPriceItems(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const { items } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ success: false, code: 'ITEMS_REQUIRED', message: 'Valid items array is required' });
      return;
    }
    const result = await pricingService.confirmImportPriceItems(hospitalId, items, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listPricingRules(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = {
      ruleType: req.query.ruleType as string | undefined,
      subjectType: req.query.subjectType as string | undefined,
      status: req.query.status as string | undefined,
    };
    const rules = await pricingService.listPricingRules(hospitalId, query);
    res.json({ success: true, data: rules });
  } catch (err) {
    next(err);
  }
}

export async function createPricingRule(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const rule = await pricingService.createPricingRule(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: rule });
  } catch (err) {
    next(err);
  }
}

export async function createPriceVersionForId(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const priceItemId = param(req, 'id');
    const version = await pricingService.createPriceVersion(hospitalId, { ...req.body, priceItemId }, actorId);
    res.status(201).json({ success: true, data: version });
  } catch (err) {
    next(err);
  }
}

export async function copyTariff(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const result = await pricingService.copyTariff(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
