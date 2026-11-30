import { Request, Response } from 'express';
import * as service from './password-requests.service';
import { PasswordRequestFilterSchema } from './password-requests.schemas';

const param = (req: Request, key: string): string => req.params[key] as string;
const ok = (res: Response, data: unknown) => res.json({ success: true, data });
const fail = (res: Response, err: unknown) => {
  const e = err as { status?: number; code?: string; message?: string };
  res.status(e.status ?? 500).json({ success: false, code: e.code ?? 'ERROR', message: e.message ?? 'Error' });
};

export const list = async (req: Request, res: Response) => {
  const parsed = PasswordRequestFilterSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Validation failed', details: parsed.error.flatten().fieldErrors });
    return;
  }
  try { ok(res, await service.listPasswordRequests(parsed.data)); }
  catch (e) { fail(res, e); }
};

export const getOne = async (req: Request, res: Response) => {
  try { ok(res, await service.getPasswordRequest(param(req, 'id'))); }
  catch (e) { fail(res, e); }
};

export const approve = async (req: Request, res: Response) => {
  try {
    // The response holds a password: never cache it
    res.setHeader('Cache-Control', 'no-store');
    ok(res, await service.approvePasswordRequest(param(req, 'id'), req.user!.sub));
  } catch (e) { fail(res, e); }
};

export const reject = async (req: Request, res: Response) => {
  try { ok(res, await service.rejectPasswordRequest(param(req, 'id'), req.body, req.user!.sub)); }
  catch (e) { fail(res, e); }
};
