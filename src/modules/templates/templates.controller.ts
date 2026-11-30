import { prisma } from '../../db/prisma';
import { Request, Response } from 'express';
import * as service from './templates.service';

const param = (req: Request, key: string): string => req.params[key] as string;
const ok = (res: Response, data: unknown, status = 200) => res.status(status).json({ success: true, data });
const fail = (res: Response, err: unknown) => {
  const e = err as { status?: number; code?: string; message?: string };
  res.status(e.status ?? 500).json({ success: false, code: e.code ?? 'ERROR', message: e.message ?? 'Error' });
};

export const list = async (req: Request, res: Response) => {
  try { ok(res, await service.listTemplates(req.query as unknown as Parameters<typeof service.listTemplates>[0])); }
  catch (e) { fail(res, e); }
};
export const create = async (req: Request, res: Response) => {
  try { ok(res, await service.createTemplate(req.body, req.user!.sub), 201); }
  catch (e) { fail(res, e); }
};
export const getOne = async (req: Request, res: Response) => {
  try { ok(res, await service.getTemplate(param(req, 'id'))); }
  catch (e) { fail(res, e); }
};
export const update = async (req: Request, res: Response) => {
  try { ok(res, await service.updateTemplate(param(req, 'id'), req.body, req.user!.sub)); }
  catch (e) { fail(res, e); }
};
export const preview = async (req: Request, res: Response) => {
  try { ok(res, await service.previewTemplate(param(req, 'id'), req.body?.sampleValues)); }
  catch (e) { fail(res, e); }
};
export const test = async (req: Request, res: Response) => {
  try {
    // Always the logged-in user's own address
    const me = await prisma.user.findUnique({ where: { id: req.user!.sub }, select: { email: true } });
    const result = await service.sendTestEmail(param(req, 'id'), me?.email ?? '');
    ok(res, { message: 'Test email sent', ...result });
  } catch (e) { fail(res, e); }
};
export const duplicate = async (req: Request, res: Response) => {
  try { ok(res, await service.duplicateTemplate(param(req, 'id'), req.user!.sub), 201); }
  catch (e) { fail(res, e); }
};
export const updateStatus = async (req: Request, res: Response) => {
  try { await service.updateTemplateStatus(param(req, 'id'), req.body.status, req.user!.sub); ok(res, { message: 'Status updated' }); }
  catch (e) { fail(res, e); }
};
