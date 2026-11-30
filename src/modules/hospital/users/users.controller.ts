import { Request, Response, NextFunction } from 'express';
import * as usersService from './users.service';

function param(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? val[0] : (val ?? '');
}

export async function listUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = {
      search: req.query.search as string | undefined,
      role: req.query.role as string | undefined,
      subRole: req.query.subRole as string | undefined,
      departmentId: req.query.departmentId as string | undefined,
      branchId: (req.query.branchId as string | undefined) ?? (req.branchId ?? undefined),
      status: req.query.status as string | undefined,
      credentialExpiring: req.query.credentialExpiring as string | undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    };
    const result = await usersService.listUsers(hospitalId, query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const user = await usersService.getUserById(hospitalId, param(req, 'id'));
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
}

export async function createUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const data = {
      ...req.body,
      branchId: req.body.branchId ?? (req.branchId ?? undefined),
    };
    const user = await usersService.createUser(hospitalId, data, actorId);
    res.status(201).json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
}

export async function updateUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const user = await usersService.updateUser(hospitalId, param(req, 'id'), req.body, actorId);
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
}

export async function changeUserRole(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const user = await usersService.changeUserRole(hospitalId, param(req, 'id'), req.body, actorId);
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
}

export async function updateUserStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const { status, handoverDoctorId, handoverNotes } = req.body;
    const user = await usersService.updateUserStatus(
      hospitalId,
      param(req, 'id'),
      status,
      { handoverDoctorId, handoverNotes },
      actorId,
    );
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
}

export async function resetUserPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const result = await usersService.resetUserPassword(hospitalId, param(req, 'id'), actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function unlockUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const user = await usersService.unlockUser(hospitalId, param(req, 'id'), actorId);
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
}

export async function logoutAllUserSessions(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const result = await usersService.logoutAllUserSessions(hospitalId, param(req, 'id'), actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function assignExtraAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const { extraAccess, reason } = req.body;
    const user = await usersService.assignExtraAccess(hospitalId, param(req, 'id'), extraAccess, reason, actorId);
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
}

export async function getUserActivity(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const activity = await usersService.getUserActivity(hospitalId, param(req, 'id'));
    res.json({ success: true, data: activity });
  } catch (err) {
    next(err);
  }
}

export async function getUserLimits(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const limits = await usersService.getUserLimits(hospitalId);
    res.json({ success: true, data: limits });
  } catch (err) {
    next(err);
  }
}

export async function exportUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const buffer = await usersService.exportUsers(hospitalId);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="staff-${Date.now()}.xlsx"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function getImportTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const buffer = await usersService.getImportTemplate();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="staff-import-template.xlsx"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function importUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    if (!req.file?.buffer) {
      res.status(400).json({ success: false, code: 'FILE_REQUIRED', message: 'Excel file is required' });
      return;
    }
    const result = await usersService.importUsers(hospitalId, req.file.buffer, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function confirmImportUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const importId = param(req, 'id');
    const { validUsers } = req.body;
    const result = await usersService.confirmImportUsers(hospitalId, importId, validUsers, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
