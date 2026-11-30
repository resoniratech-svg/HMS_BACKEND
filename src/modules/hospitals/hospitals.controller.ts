import { Request, Response } from 'express';
import * as service from './hospitals.service';

const param = (req: Request, key: string): string => req.params[key] as string;
const ok = (res: Response, data: unknown, status = 200) =>
  res.status(status).json({ success: true, data });
const fail = (res: Response, err: unknown) => {
  const e = err as { status?: number; code?: string; message?: string; details?: unknown; errors?: unknown; missing?: unknown };
  res.status(e.status ?? 500).json({
    success: false, code: e.code ?? 'ERROR', message: e.message ?? 'An error occurred',
    // Validation details (e.g. which module dependencies are missing), when the service gives them
    ...(e.details !== undefined && { details: e.details }),
    ...(e.errors !== undefined && { errors: e.errors }),
    ...(e.missing !== undefined && { missing: e.missing }),
  });
};

export const listHospitals = async (req: Request, res: Response) => {
  try { ok(res, await service.listHospitals(req.query as unknown as Parameters<typeof service.listHospitals>[0])); }
  catch (e) { fail(res, e); }
};
export const getTypeDefaults = async (req: Request, res: Response) => {
  try { ok(res, await service.getTypeDefaults(String(req.query.hospitalType ?? ''))); }
  catch (e) { fail(res, e); }
};
export const createHospital = async (req: Request, res: Response) => {
  try { ok(res, await service.createHospital(req.body, req.user!.sub, req.ip ?? ''), 201); }
  catch (e) { fail(res, e); }
};
export const exportHospitals = async (req: Request, res: Response) => {
  try {
    const buffer = await service.exportHospitals(req.query as unknown as Parameters<typeof service.exportHospitals>[0]);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="hospitals.xlsx"');
    res.send(buffer);
  } catch (e) { fail(res, e); }
};
export const checkSubdomain = async (req: Request, res: Response) => {
  try { ok(res, await service.checkSubdomain(String(req.query.value ?? ''))); }
  catch (e) { fail(res, e); }
};
export const getHospital = async (req: Request, res: Response) => {
  try { ok(res, await service.getHospital(param(req, 'id'))); }
  catch (e) { fail(res, e); }
};
export const updateHospital = async (req: Request, res: Response) => {
  try { ok(res, await service.updateHospital(param(req, 'id'), req.body, req.user!.sub)); }
  catch (e) { fail(res, e); }
};
export const uploadLogo = async (req: Request, res: Response) => {
  try {
    if (!req.file) { res.status(400).json({ success: false, code: 'NO_FILE', message: 'No file uploaded' }); return; }
    ok(res, await service.uploadLogo(param(req, 'id'), req.file, req.user!.sub));
  } catch (e) { fail(res, e); }
};
export const changePlan = async (req: Request, res: Response) => {
  try { ok(res, await service.changePlan(param(req, 'id'), req.body, req.user!.sub)); }
  catch (e) { fail(res, e); }
};
export const updateModules = async (req: Request, res: Response) => {
  try { ok(res, { message: 'Modules updated', ...(await service.updateModules(param(req, 'id'), req.body, req.user!.sub)) }); }
  catch (e) { fail(res, e); }
};
export const changeStatus = async (req: Request, res: Response) => {
  try { await service.changeStatus(param(req, 'id'), req.body, req.user!.sub, req.ip ?? ''); ok(res, { message: 'Status updated' }); }
  catch (e) { fail(res, e); }
};
export const getHospitalAdmins = async (req: Request, res: Response) => {
  try { ok(res, await service.getHospitalAdmins(param(req, 'id'))); }
  catch (e) { fail(res, e); }
};
export const addHospitalAdmin = async (req: Request, res: Response) => {
  try { ok(res, await service.addHospitalAdmin(param(req, 'id'), req.body, req.user!.sub), 201); }
  catch (e) { fail(res, e); }
};
export const resendAdminLogin = async (req: Request, res: Response) => {
  try { await service.resendAdminLogin(param(req, 'id'), param(req, 'userId'), req.user!.sub); ok(res, { message: 'Login email resent' }); }
  catch (e) { fail(res, e); }
};
export const setAdminStatus = async (req: Request, res: Response) => {
  try { ok(res, await service.setHospitalAdminStatus(param(req, 'id'), param(req, 'userId'), req.body, req.user!.sub)); }
  catch (e) { fail(res, e); }
};
export const getConfig = async (req: Request, res: Response) => {
  try { ok(res, await service.getHospitalConfig(param(req, 'id'))); }
  catch (e) { fail(res, e); }
};
export const updateConfig = async (req: Request, res: Response) => {
  try { ok(res, await service.updateHospitalConfig(param(req, 'id'), req.body, req.user!.sub)); }
  catch (e) { fail(res, e); }
};
export const getRoles = async (req: Request, res: Response) => {
  try { ok(res, await service.getHospitalRoles(param(req, 'id'))); }
  catch (e) { fail(res, e); }
};
export const getUsage = async (req: Request, res: Response) => {
  try { ok(res, await service.getHospitalUsage(param(req, 'id'))); }
  catch (e) { fail(res, e); }
};
export const getOnboarding = async (req: Request, res: Response) => {
  try { ok(res, await service.getHospitalOnboarding(param(req, 'id'))); }
  catch (e) { fail(res, e); }
};
export const getEntitlements = async (req: Request, res: Response) => {
  try { ok(res, await service.getHospitalEntitlements(param(req, 'id'))); }
  catch (e) { fail(res, e); }
};
export const checkEntitlement = async (req: Request, res: Response) => {
  try { ok(res, await service.checkHospitalEntitlement(param(req, 'id'), req.body, req.user?.sub)); }
  catch (e) { fail(res, e); }
};
