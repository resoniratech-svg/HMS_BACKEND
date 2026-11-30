import { Request, Response } from 'express';
import * as service from './support.service';
import { prisma } from '../../db/prisma';
import { TicketFilterSchema } from './support.schemas';

const param = (req: Request, key: string): string => req.params[key] as string;
const ok = (res: Response, data: unknown, status = 200) => res.status(status).json({ success: true, data });
const fail = (res: Response, err: unknown) => {
  const e = err as { status?: number; code?: string; message?: string };
  res.status(e.status ?? 500).json({ success: false, code: e.code ?? 'ERROR', message: e.message ?? 'Error' });
};

// Tickets
export const listTickets = async (req: Request, res: Response) => {
  const parsed = TicketFilterSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Validation failed', details: parsed.error.flatten().fieldErrors });
    return;
  }
  try { ok(res, await service.listTickets(parsed.data)); }
  catch (e) { fail(res, e); }
};
export const createTicket = async (req: Request, res: Response) => {
  try {
    const files = (req.files as Express.Multer.File[]) ?? [];
    ok(res, await service.createTicket(req.body, req.user!.sub, files), 201);
  } catch (e) { fail(res, e); }
};
export const getTicket = async (req: Request, res: Response) => {
  try { ok(res, await service.getTicket(param(req, 'id'))); }
  catch (e) { fail(res, e); }
};
export const addMessage = async (req: Request, res: Response) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user!.sub }, select: { name: true } });
    ok(res, await service.addMessage(param(req, 'id'), req.body, req.user!.sub, user?.name ?? 'Unknown'));
  } catch (e) { fail(res, e); }
};
export const updateTicket = async (req: Request, res: Response) => {
  try { ok(res, await service.updateTicket(param(req, 'id'), req.body, req.user!.sub)); }
  catch (e) { fail(res, e); }
};
export const requestAccess = async (req: Request, res: Response) => {
  try { await service.requestSupportAccess(param(req, 'id'), req.body, req.user!.sub); ok(res, { message: 'Access requested' }); }
  catch (e) { fail(res, e); }
};
export const revokeAccess = async (req: Request, res: Response) => {
  try { await service.revokeSupportAccess(param(req, 'id'), req.user!.sub); ok(res, { message: 'Access revoked' }); }
  catch (e) { fail(res, e); }
};

// Hospital-side: approve or reject a support access request
export const decideAccess = async (req: Request, res: Response) => {
  try {
    ok(res, await service.decideSupportAccess(param(req, 'ticketId'), req.body, req.user!.sub, req.user!.hospitalId ?? ''));
  } catch (e) { fail(res, e); }
};
