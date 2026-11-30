import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import * as tasksService from './tasks.service';

export async function getTasksHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const { wardId, ward, encounterId, nurseUserId, status, taskType, scope } = req.query as Record<string, string>;
    // scope=mine (default when nothing narrows the list): her tasks; scope=ward: the ward's tasks
    const effectiveNurseId =
      scope === 'mine' || (!scope && !nurseUserId && !encounterId && !(ward ?? wardId)) ? userId : nurseUserId;

    const result = await tasksService.getNursingTaskList(hospitalId, {
      wardId: ward ?? wardId,
      encounterId,
      nurseUserId: effectiveNurseId,
      status,
      taskType,
    });

    res.json({ success: true, total: result.length, data: result });
  } catch (err) {
    next(err);
  }
}

export async function createTaskHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await tasksService.createNursingTask(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function completeTaskHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const taskId = req.params.taskId as string;
    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await tasksService.completeNursingTask(hospitalId, taskId, userId, req.body?.notes);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function markTaskNotDoneHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const taskId = req.params.taskId as string;
    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await tasksService.markTaskNotDone(hospitalId, taskId, userId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function delegateTaskHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const taskId = req.params.taskId as string;
    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await tasksService.delegateNursingTask(hospitalId, taskId, userId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function carryOverTaskHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const taskId = req.params.taskId as string;
    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await tasksService.carryOverNursingTask(hospitalId, taskId, userId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function collectSampleHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const taskId = req.params.taskId as string;
    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await tasksService.collectSampleTask(hospitalId, taskId, userId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function createCarePlanHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    const encounterId = req.params.encounterId as string;
    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await tasksService.createCarePlan(hospitalId, encounterId, userId, userRole, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function evaluateCarePlanHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    let encounterId = req.params.encounterId as string;
    const noteId = req.params.noteId as string;

    if (!encounterId && noteId && hospitalId) {
      const note = await prisma.clinicalNote.findFirst({
        where: { id: noteId, hospitalId },
      });
      if (note?.encounterId) {
        encounterId = note.encounterId;
      }
      if (!req.body.carePlanNoteId) {
        req.body.carePlanNoteId = noteId;
      }
    }

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await tasksService.evaluateCarePlan(hospitalId, encounterId, userId, userRole, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getCarePlansHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const encounterId = req.params.encounterId as string;
    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await tasksService.getCarePlans(hospitalId, encounterId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getSampleCollectionsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const wardId = (req.query.wardId ?? req.query.ward) as string | undefined;
    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const viewerId = req.hospitalUser?.sub ?? req.user?.sub;
    const result = await tasksService.getSampleCollections(hospitalId, wardId, viewerId);
    res.json({ success: true, total: result.orders.length + result.tasks.length, data: result });
  } catch (err) {
    next(err);
  }
}

export async function collectSampleByOrderHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const orderId = (req.params.orderId || req.params.id) as string;
    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await tasksService.collectSampleByOrder(hospitalId, orderId, userId, req.body);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function markSampleSentByOrderHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const orderId = (req.params.orderId || req.params.id) as string;
    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await tasksService.markSampleSentByOrder(hospitalId, orderId, userId);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function escalateTaskHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const taskId = (req.params.taskId || req.params.id) as string;
    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await tasksService.escalateNursingTask(hospitalId, taskId, userId, req.body?.reason);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

