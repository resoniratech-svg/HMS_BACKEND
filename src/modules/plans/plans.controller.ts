import { Request, Response } from 'express';
import * as service from './plans.service';

const param = (req: Request, key: string): string => req.params[key] as string;
const ok = (res: Response, data: unknown, status = 200) =>
  res.status(status).json({ success: true, data });
const fail = (res: Response, err: unknown) => {
  const e = err as { status?: number; code?: string; message?: string };
  res.status(e.status ?? 500).json({ success: false, code: e.code ?? 'ERROR', message: e.message ?? 'An error occurred' });
};

export const getModuleCatalogue = (_req: Request, res: Response) =>
  ok(res, service.getModuleCatalogue());

export const listPlans = async (req: Request, res: Response) => {
  try { ok(res, await service.listPlans(req.query as unknown as Parameters<typeof service.listPlans>[0])); }
  catch (e) { fail(res, e); }
};
export const getPlan = async (req: Request, res: Response) => {
  try { ok(res, await service.getPlan(param(req, 'id'))); }
  catch (e) { fail(res, e); }
};
export const createPlan = async (req: Request, res: Response) => {
  try { ok(res, await service.createPlan(req.body, req.user!.sub), 201); }
  catch (e) { fail(res, e); }
};
export const updatePlan = async (req: Request, res: Response) => {
  try { ok(res, await service.updatePlan(param(req, 'id'), req.body, req.user!.sub)); }
  catch (e) { fail(res, e); }
};
export const duplicatePlan = async (req: Request, res: Response) => {
  try { ok(res, await service.duplicatePlan(param(req, 'id'), req.user!.sub), 201); }
  catch (e) { fail(res, e); }
};
export const updatePlanStatus = async (req: Request, res: Response) => {
  try {
    await service.updatePlanStatus(param(req, 'id'), req.body.status, req.user!.sub);
    ok(res, { message: 'Plan status updated' });
  } catch (e) { fail(res, e); }
};
