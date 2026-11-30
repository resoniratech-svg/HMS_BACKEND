import { Request, Response, NextFunction } from 'express';
import * as credentialsService from './credentials.service';

function param(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? val[0] : (val ?? '');
}

export async function listCredentialsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = {
      status: req.query.status as string | undefined,
      type: req.query.type as string | undefined,
      department: req.query.department as string | undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 50,
    };
    const result = await credentialsService.listCredentials(hospitalId, query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function addCredentialHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const employeeId = param(req, 'id');
    const actorId = req.hospitalUser!.sub;
    const cred = await credentialsService.addCredential(hospitalId, employeeId, req.body, actorId);
    res.status(201).json({ success: true, data: cred });
  } catch (err) {
    next(err);
  }
}

export async function updateCredentialHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const employeeId = param(req, 'id');
    const credId = param(req, 'credId');
    const actorId = req.hospitalUser!.sub;
    const cred = await credentialsService.updateCredential(hospitalId, employeeId, credId, req.body, actorId);
    res.json({ success: true, data: cred });
  } catch (err) {
    next(err);
  }
}

export async function verifyCredentialHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const employeeId = param(req, 'id') || param(req, 'employeeId');
    const credId = param(req, 'credId') || req.body?.credentialId;
    const actorId = req.hospitalUser?.sub ?? (req.user as any)?.sub ?? 'system';
    const cred = await credentialsService.verifyCredential(hospitalId, employeeId, credId, req.body, actorId);
    res.json({ success: true, data: cred });
  } catch (err) {
    next(err);
  }
}

export async function addTrainingHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const employeeId = param(req, 'id');
    const actorId = req.hospitalUser!.sub;
    const training = await credentialsService.addTraining(hospitalId, employeeId, req.body, actorId);
    res.status(201).json({ success: true, data: training });
  } catch (err) {
    next(err);
  }
}

export async function listDueTrainingsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = {
      days: Number(req.query.days) || 30,
      name: req.query.name as string | undefined,
      department: req.query.department as string | undefined,
      status: (req.query.status as any) || 'all',
    };
    const result = await credentialsService.listDueTrainings(hospitalId, query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
