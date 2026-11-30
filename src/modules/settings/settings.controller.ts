import { prisma } from '../../db/prisma';
import { Request, Response } from 'express';
import * as service from './settings.service';

const param = (req: Request, key: string): string => req.params[key] as string;
const ok = (res: Response, data: unknown) => res.json({ success: true, data });
const fail = (res: Response, err: unknown) => {
  const e = err as { status?: number; code?: string; message?: string; details?: unknown };
  res.status(e.status ?? 500).json({ success: false, code: e.code ?? 'ERROR', message: e.message ?? 'Error', details: e.details });
};

export const getAllSettings = async (_req: Request, res: Response) => {
  try { ok(res, await service.getSettings()); }
  catch (e) { fail(res, e); }
};
export const getOneSetting = async (req: Request, res: Response) => {
  try { ok(res, await service.getSettings(param(req, 'key'))); }
  catch (e) { fail(res, e); }
};
export const updateSetting = async (req: Request, res: Response) => {
  try { ok(res, await service.updateSettings(param(req, 'key'), req.body, req.user!.sub)); }
  catch (e) { fail(res, e); }
};
export const resetHospitalDefaults = async (req: Request, res: Response) => {
  try { ok(res, await service.resetHospitalDefaults(req.user!.sub)); }
  catch (e) { fail(res, e); }
};
export const testSmtp = async (req: Request, res: Response) => {
  try {
    // Defaults to the logged-in user's own email
    let to = typeof req.body?.email === 'string' ? req.body.email : '';
    if (!to && typeof req.body?.toEmail === 'string') to = req.body.toEmail;
    if (!to && typeof req.body?.to_email === 'string') to = req.body.to_email;
    if (!to) {
      const me = await prisma.user.findUnique({ where: { id: req.user!.sub }, select: { email: true } });
      to = me?.email ?? '';
    }
    ok(res, await service.testSmtp(to, req.user!.sub));
  }
  catch (e) { fail(res, e); }
};
export const testSms = async (req: Request, res: Response) => {
  try { ok(res, await service.testSms(req.user!.sub)); }
  catch (e) { fail(res, e); }
};
export const testWhatsapp = async (req: Request, res: Response) => {
  try { ok(res, await service.testWhatsapp(req.user!.sub)); }
  catch (e) { fail(res, e); }
};
export const testPaymentGateway = async (req: Request, res: Response) => {
  try { ok(res, await service.testPaymentGateway(req.user!.sub)); }
  catch (e) { fail(res, e); }
};
export const testAbdm = async (req: Request, res: Response) => {
  try { ok(res, await service.testAbdm(req.user!.sub)); }
  catch (e) { fail(res, e); }
};
export const uploadCompanyLogo = async (req: Request, res: Response) => {
  if (!req.file) { res.status(400).json({ success: false, code: 'NO_FILE', message: 'No file uploaded' }); return; }
  try { ok(res, await service.setCompanyLogo(req.file, req.user!.sub)); }
  catch (e) { fail(res, e); }
};
