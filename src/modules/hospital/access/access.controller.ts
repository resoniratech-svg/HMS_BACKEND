import { Request, Response, NextFunction } from 'express';
import * as accessService from './access.service';

function param(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? val[0] : (val ?? '');
}

export async function getAccessGrid(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const grid = await accessService.getAccessGrid(hospitalId);
    res.json({ success: true, data: grid });
  } catch (err) {
    next(err);
  }
}

export async function listRoles(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const roles = await accessService.listRoles(hospitalId);
    res.json({ success: true, data: roles });
  } catch (err) {
    next(err);
  }
}

export async function getRole(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const role = await accessService.getRoleById(hospitalId, param(req, 'id'));
    res.json({ success: true, data: role });
  } catch (err) {
    next(err);
  }
}

export async function createCustomRole(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const role = await accessService.createCustomRole(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: role });
  } catch (err) {
    next(err);
  }
}

export async function updateRole(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const role = await accessService.updateRole(hospitalId, param(req, 'id'), req.body, actorId);
    res.json({ success: true, data: role });
  } catch (err) {
    next(err);
  }
}

export async function updateRolePermissions(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const role = await accessService.updateRolePermissions(hospitalId, param(req, 'id'), req.body.permissions, actorId);
    res.json({ success: true, data: role });
  } catch (err) {
    next(err);
  }
}

export async function resetRole(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const role = await accessService.resetRoleToDefault(hospitalId, param(req, 'id'), actorId);
    res.json({ success: true, data: role });
  } catch (err) {
    next(err);
  }
}

export async function compareRole(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const diff = await accessService.compareRoleWithDefault(hospitalId, param(req, 'id'));
    res.json({ success: true, data: diff });
  } catch (err) {
    next(err);
  }
}

export async function previewSidebar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const idOrRole = param(req, 'id') || (req.query.role as string) || (req.query.roleCode as string) || 'doctor';
    const sidebar = await accessService.previewSidebar(hospitalId, idOrRole);
    res.json({ success: true, data: sidebar });
  } catch (err) {
    next(err);
  }
}

export async function getAccessHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const history = await accessService.getAccessHistory(hospitalId);
    res.json({ success: true, data: history });
  } catch (err) {
    next(err);
  }
}
