import { Request, Response } from 'express';
import * as service from './users.service';

const param = (req: Request, key: string): string => req.params[key] as string;
const ok = (res: Response, data: unknown, status = 200) => res.status(status).json({ success: true, data });
const fail = (res: Response, err: unknown) => {
  const e = err as { status?: number; code?: string; message?: string };
  res.status(e.status ?? 500).json({ success: false, code: e.code ?? 'ERROR', message: e.message ?? 'Error' });
};

export const list = async (req: Request, res: Response) => {
  try { ok(res, await service.listUsers(req.query as unknown as Parameters<typeof service.listUsers>[0])); }
  catch (e) { fail(res, e); }
};
export const create = async (req: Request, res: Response) => {
  try { ok(res, await service.createUser(req.body, req.user!.sub), 201); }
  catch (e) { fail(res, e); }
};
export const getOne = async (req: Request, res: Response) => {
  try { ok(res, await service.getUser(param(req, 'id'))); }
  catch (e) { fail(res, e); }
};
export const update = async (req: Request, res: Response) => {
  try { ok(res, await service.updateUser(param(req, 'id'), req.body, req.user!.sub)); }
  catch (e) { fail(res, e); }
};
export const resetPassword = async (req: Request, res: Response) => {
  try {
    const { emailSent } = await service.resetPassword(param(req, 'id'), req.user!.sub);
    ok(res, { message: emailSent ? 'Temporary password sent' : 'Password reset, but the email could not be sent. Check SMTP and try again.', emailSent });
  }
  catch (e) { fail(res, e); }
};
export const unlock = async (req: Request, res: Response) => {
  try { await service.unlockUser(param(req, 'id'), req.user!.sub); ok(res, { message: 'User unlocked' }); }
  catch (e) { fail(res, e); }
};
export const updateStatus = async (req: Request, res: Response) => {
  try { await service.updateUserStatus(param(req, 'id'), req.body.status, req.user!.sub); ok(res, { message: 'Status updated' }); }
  catch (e) { fail(res, e); }
};
export const logoutAll = async (req: Request, res: Response) => {
  try { await service.logoutAllUserSessions(param(req, 'id'), req.user!.sub); ok(res, { message: 'All sessions terminated' }); }
  catch (e) { fail(res, e); }
};
