import { Request, Response } from 'express';
import fs from 'fs/promises';
import * as service from './imports.service';
import { ImportFilterSchema } from './imports.schemas';

const param = (req: Request, key: string): string => req.params[key] as string;
const ok = (res: Response, data: unknown, status = 200) => res.status(status).json({ success: true, data });
const fail = (res: Response, err: unknown) => {
  const e = err as { status?: number; code?: string; message?: string };
  res.status(e.status ?? 500).json({ success: false, code: e.code ?? 'ERROR', message: e.message ?? 'Error' });
};
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const listImports = async (req: Request, res: Response) => {
  const parsed = ImportFilterSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Validation failed', details: parsed.error.flatten().fieldErrors });
    return;
  }
  try { ok(res, await service.listImports(parsed.data)); }
  catch (e) { fail(res, e); }
};

export const downloadTemplate = async (req: Request, res: Response) => {
  try {
    const type = param(req, 'type');
    const buffer = await service.getImportTemplate(type);
    res.setHeader('Content-Type', XLSX);
    res.setHeader('Content-Disposition', `attachment; filename="${type}_template.xlsx"`);
    res.send(buffer);
  } catch (e) { fail(res, e); }
};

export const uploadImport = async (req: Request, res: Response) => {
  if (!req.file) { res.status(400).json({ success: false, code: 'NO_FILE', message: 'No file uploaded' }); return; }
  try {
    ok(res, await service.createImport(req.body, req.file, req.user!.sub), 201);
  } catch (e) {
    await fs.rm(req.file.path, { force: true }).catch(() => undefined);
    fail(res, e);
  }
};

export const confirmImport = async (req: Request, res: Response) => {
  try { ok(res, await service.confirmImport(param(req, 'id'), req.user!.sub)); }
  catch (e) { fail(res, e); }
};

export const cancelImport = async (req: Request, res: Response) => {
  try { await service.cancelImport(param(req, 'id'), req.user!.sub); ok(res, { message: 'Import cancelled' }); }
  catch (e) { fail(res, e); }
};

export const downloadErrors = async (req: Request, res: Response) => {
  try {
    const buffer = await service.getImportErrors(param(req, 'id'));
    res.setHeader('Content-Type', XLSX);
    res.setHeader('Content-Disposition', 'attachment; filename="import_errors.xlsx"');
    res.send(buffer);
  } catch (e) { fail(res, e); }
};
