import { Request, Response, NextFunction } from 'express';
import * as receivablesService from './receivables.service';
import {
  ListReceivablesQuerySchema,
  SendReceivableReminderSchema,
  ReceivableWriteOffRequestSchema,
} from './receivables.schemas';

export async function getReceivablesSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const result = await receivablesService.getReceivablesSummary(hospitalId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listReceivables(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const query = ListReceivablesQuerySchema.parse(req.query);
    const result = await receivablesService.listReceivables(hospitalId, query);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function sendReceivableReminder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const body = SendReceivableReminderSchema.parse(req.body);
    const result = await receivablesService.sendReceivableReminder(hospitalId, body, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function requestReceivableWriteOff(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).hospitalUser || (req as any).user;
    const actor = {
      sub: user?.sub || '',
      role: user?.role || '',
      subRole: user?.subRole,
      branchId: user?.branchId || null,
    };
    const body = ReceivableWriteOffRequestSchema.parse(req.body);
    const result = await receivablesService.requestReceivableWriteOff(hospitalId, body, actor);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
