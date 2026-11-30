import { randomUUID } from 'crypto';
import { Request, Response } from 'express';
import * as service from './masters.service';
import { FIXED_LOOKUPS } from '../../config/constants';

const param = (req: Request, key: string): string => req.params[key] as string;
const ok = (res: Response, data: unknown, status = 200) =>
  res.status(status).json({ success: true, data });
const fail = (res: Response, err: unknown) => {
  const e = err as { status?: number; code?: string; message?: string };
  res.status(e.status ?? 500).json({ success: false, code: e.code ?? 'ERROR', message: e.message ?? 'Error' });
};

export const list = async (req: Request, res: Response) => {
  try {
    const type = String(req.params.type || req.query.type || '');
    if (!type) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Master type is required (e.g. /masters/drug or /masters?type=drug)' });
      return;
    }
    ok(res, await service.listMasterItems(type, req.query as unknown as Parameters<typeof service.listMasterItems>[1]));
  }
  catch (e) { fail(res, e); }
};
export const create = async (req: Request, res: Response) => {
  try {
    const type = String(req.params.type || req.body?.type || '');
    if (!type) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Master type is required (e.g. /masters/drug or body.type)' });
      return;
    }
    const body = { ...req.body };
    const rawData = { ...(body.data || {}), ...(body.meta || {}) };
    if (body.category && !rawData.category) rawData.category = body.category;
    if (body.description && !rawData.description) rawData.description = body.description;

    // Normalizations for drug
    if (type === 'drug') {
      if (rawData.brand && !rawData.brand_names) {
        rawData.brand_names = Array.isArray(rawData.brand) ? rawData.brand : [rawData.brand];
      }
      if (rawData.hsnCode && !rawData.hsn_code) {
        rawData.hsn_code = rawData.hsnCode;
      }
      if (rawData.form && !rawData.dosage_form) {
        const formStr = String(rawData.form).trim().toLowerCase();
        if (formStr.includes('tab')) rawData.dosage_form = 'TAB';
        else if (formStr.includes('cap')) rawData.dosage_form = 'CAP';
        else if (formStr.includes('syp') || formStr.includes('syrup')) rawData.dosage_form = 'SYP';
        else if (formStr.includes('inj')) rawData.dosage_form = 'INJ';
        else rawData.dosage_form = 'OTH';
      }
    }
    body.data = rawData;

    ok(res, await service.createMasterItem(type, body, req.user!.sub), 201);
  }
  catch (e) { fail(res, e); }
};
export const update = async (req: Request, res: Response) => {
  try {
    let id = String(req.params.id || '');
    let type = String(req.params.type || '');
    const { prisma } = await import('../../db/prisma');
    if (!type && id) {
      const existing = await prisma.masterItem.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Master item not found' });
        return;
      }
      type = existing.masterType;
    }
    const body = { ...req.body };
    if (!body.data && body.meta) {
      body.data = { ...body.meta };
    }
    ok(res, await service.updateMasterItem(type, id, body, req.user!.sub));
  }
  catch (e) { fail(res, e); }
};
export const updateStatus = async (req: Request, res: Response) => {
  try {
    let id = String(req.params.id || '');
    let type = String(req.params.type || '');
    const { prisma } = await import('../../db/prisma');
    if (!type && id) {
      const existing = await prisma.masterItem.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Master item not found' });
        return;
      }
      type = existing.masterType;
    }
    await service.updateMasterItemStatus(type, id, req.body.status, req.user!.sub);
    ok(res, { message: 'Status updated' });
  }
  catch (e) { fail(res, e); }
};
export const deleteItem = async (req: Request, res: Response) => {
  try {
    let id = String(req.params.id || '');
    let type = String(req.params.type || '');
    const { prisma } = await import('../../db/prisma');
    if (!type && id) {
      const existing = await prisma.masterItem.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Master item not found' });
        return;
      }
      type = existing.masterType;
    }
    await service.updateMasterItemStatus(type, id, 'inactive', req.user!.sub);
    ok(res, { message: 'Master item deactivated' });
  }
  catch (e) { fail(res, e); }
};
export const getTemplate = async (req: Request, res: Response) => {
  try {
    const type = param(req, 'type');
    const buffer = await service.getImportTemplate(type);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${type}_template.xlsx"`);
    res.send(buffer);
  } catch (e) { fail(res, e); }
};

// In-memory store for validated import data (use Redis in production)
// Validated rows wait here for "Confirm import"; entries expire after 30 minutes
const IMPORT_TTL_MS = 30 * 60 * 1000;
const importCache = new Map<string, { rows: Record<string, unknown>[]; userId: string; type: string; expires: number }>();
function pruneImportCache(): void {
  const now = Date.now();
  for (const [key, entry] of importCache) if (entry.expires < now) importCache.delete(key);
}

export const validateImport = async (req: Request, res: Response) => {
  try {
    if (!req.file) { res.status(400).json({ success: false, code: 'NO_FILE', message: 'No file uploaded' }); return; }
    const type = param(req, 'type');
    const result = await service.validateImport(type, req.file.buffer, req.user!.sub);
    pruneImportCache();
    const cacheKey = randomUUID();
    importCache.set(cacheKey, { rows: result.tempData, userId: req.user!.sub, type, expires: Date.now() + IMPORT_TTL_MS });
    ok(res, { ...result, cacheKey, tempData: undefined });
  } catch (e) { fail(res, e); }
};
export const confirmImport = async (req: Request, res: Response) => {
  try {
    // Only rows the server validated can be imported, by the same user, for the same type
    pruneImportCache();
    const { cacheKey } = (req.body ?? {}) as { cacheKey?: string };
    const entry = cacheKey ? importCache.get(cacheKey) : undefined;
    if (!entry || entry.userId !== req.user!.sub || entry.type !== param(req, 'type') || entry.rows.length === 0) {
      res.status(400).json({ success: false, code: 'NO_DATA', message: 'No validated rows to import. Upload and validate the file again.' });
      return;
    }
    importCache.delete(cacheKey!);
    const result = await service.confirmImport(param(req, 'type'), entry.rows, req.user!.sub);
    ok(res, result);
  } catch (e) { fail(res, e); }
};
export const exportItems = async (req: Request, res: Response) => {
  try {
    const type = param(req, 'type');
    const buffer = await service.exportMasterItems(type);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${type}_export.xlsx"`);
    res.send(buffer);
  } catch (e) { fail(res, e); }
};
export const lookups = async (req: Request, res: Response) => {
  try {
    const types = typeof req.query.types === 'string' ? req.query.types : undefined;
    ok(res, await service.getLookups(types));
  } catch (e) { fail(res, e); }
};


// GET /lookups — fixed lookup lists (visit types, discharge types, bed statuses, ...)
export const fixedLookups = (_req: Request, res: Response) => ok(res, FIXED_LOOKUPS);
