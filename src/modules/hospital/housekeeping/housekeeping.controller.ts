import { Request, Response, NextFunction } from 'express';
import * as service from './housekeeping.service';

export async function listTasks(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const branchId = req.branchId ?? undefined;
    const query = {
      type: (req.query.type as string) || (req.query.taskType as string) || undefined,
      status: req.query.status as string | undefined,
      priority: req.query.priority as string | undefined,
      locationId: req.query.locationId as string | undefined,
      assignedUserId: req.query.assignedUserId as string | undefined,
      search: req.query.search as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    };

    const result = await service.listTasks(hospitalId, query, branchId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function createTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const branchId = req.branchId ?? undefined;

    const task = await service.createTask(hospitalId, req.body, actorId, branchId);
    res.status(201).json({ success: true, data: task });
  } catch (err) {
    next(err);
  }
}

export async function getTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;

    const task = await service.getTask(hospitalId, id);
    res.json({ success: true, data: task });
  } catch (err) {
    next(err);
  }
}

export async function assignTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const task = await service.assignTask(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: task });
  } catch (err) {
    next(err);
  }
}

export async function startTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const task = await service.startTask(hospitalId, id, actorId);
    res.json({ success: true, data: task });
  } catch (err) {
    next(err);
  }
}

export async function completeTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const task = await service.completeTask(hospitalId, id, actorId, req.body.comment);
    res.json({ success: true, data: task });
  } catch (err) {
    next(err);
  }
}

export async function verifyTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const task = await service.verifyTask(hospitalId, id, actorId, req.body.comment);
    res.json({ success: true, data: task });
  } catch (err) {
    next(err);
  }
}

export async function reopenTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const task = await service.reopenTask(hospitalId, id, req.body.reason, actorId);
    res.json({ success: true, data: task });
  } catch (err) {
    next(err);
  }
}

export async function escalateTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const task = await service.escalateTask(hospitalId, id, req.body.reason, actorId);
    res.json({ success: true, data: task });
  } catch (err) {
    next(err);
  }
}

export async function addProof(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const task = await service.addTaskProof(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: task });
  } catch (err) {
    next(err);
  }
}

export async function bedReleased(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;

    const result = await service.releaseBedForCleaning(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getHousekeepingReport(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const branchId = req.branchId ?? undefined;

    const report = await service.getHousekeepingReport(hospitalId, branchId);
    res.json({ success: true, data: report });
  } catch (err) {
    next(err);
  }
}
