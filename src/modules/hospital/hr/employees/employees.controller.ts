import { Request, Response, NextFunction } from 'express';
import * as employeesService from './employees.service';

function param(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? val[0] : (val ?? '');
}

export async function listEmployeesHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const viewer = {
      userId: req.hospitalUser!.sub,
      role: req.hospitalUser!.role,
      subRole: (req.hospitalUser as any)?.subRole,
    };
    const query = {
      status: req.query.status as string | undefined,
      role: req.query.role as string | undefined,
      department: req.query.department as string | undefined,
      branch: (req.query.branch as string | undefined) ?? (req.branchId ?? undefined),
      type: req.query.type as string | undefined,
      q: req.query.q as string | undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 50,
    };
    const result = await employeesService.listEmployees(hospitalId, query, viewer);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getEmployeeHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const employeeId = param(req, 'id');
    const viewer = {
      userId: req.hospitalUser!.sub,
      role: req.hospitalUser!.role,
      subRole: (req.hospitalUser as any)?.subRole,
    };
    const employee = await employeesService.getEmployeeById(hospitalId, employeeId, viewer);
    res.json({ success: true, data: employee });
  } catch (err) {
    next(err);
  }
}

export async function createEmployeeHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const body = {
      ...req.body,
      branchId: req.body.branchId ?? (req.branchId ?? undefined),
    };
    const employee = await employeesService.createEmployee(hospitalId, actorId, body);
    res.status(201).json({ success: true, data: employee });
  } catch (err) {
    next(err);
  }
}

export async function updateEmployeeHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const employeeId = param(req, 'id');
    const actorId = req.hospitalUser!.sub;
    const employee = await employeesService.updateEmployee(hospitalId, employeeId, actorId, req.body);
    res.json({ success: true, data: employee });
  } catch (err) {
    next(err);
  }
}

export async function getProtectedDataHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const employeeId = param(req, 'id');
    const actorId = req.hospitalUser!.sub;
    const data = await employeesService.getEmployeeProtectedData(hospitalId, employeeId, actorId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function updateProtectedDataHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const employeeId = param(req, 'id');
    const actorId = req.hospitalUser!.sub;
    const data = await employeesService.updateEmployeeProtectedData(hospitalId, employeeId, actorId, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function addDocumentHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const employeeId = param(req, 'id');
    const actorId = req.hospitalUser!.sub;
    const doc = await employeesService.addEmployeeDocument(hospitalId, employeeId, actorId, req.body);
    res.status(201).json({ success: true, data: doc });
  } catch (err) {
    next(err);
  }
}

export async function linkUserHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const employeeId = param(req, 'id');
    const actorId = req.hospitalUser!.sub;
    const result = await employeesService.linkUserToEmployee(hospitalId, employeeId, req.body.userId, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function loginRequestHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const employeeId = param(req, 'id');
    const actorId = req.hospitalUser!.sub;
    const result = await employeesService.createLoginRequest(hospitalId, employeeId, actorId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function changeRequestHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const employeeId = param(req, 'id');
    const actorId = req.hospitalUser!.sub;
    const result = await employeesService.createChangeRequest(hospitalId, employeeId, actorId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getReferralsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const employeeId = param(req, 'id');
    const from = req.query.from as string | undefined;
    const to = req.query.to as string | undefined;
    const result = await employeesService.getEmployeeReferrals(hospitalId, employeeId, { from, to });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function importEmployeesHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;

    if (!req.file || !req.file.buffer) {
      res.status(400).json({ success: false, error: { message: 'Excel file is required (.xlsx)', code: 'INVALID_FILE' } });
      return;
    }

    const result = await employeesService.importEmployeesFromExcel(hospitalId, req.file.buffer, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function confirmImportHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const importId = req.body.importId || req.body.importBatchId;

    if (!importId) {
      res.status(400).json({ success: false, error: { message: 'importId is required', code: 'VALIDATION_ERROR' } });
      return;
    }

    const result = await employeesService.confirmEmployeeImport(hospitalId, importId, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
