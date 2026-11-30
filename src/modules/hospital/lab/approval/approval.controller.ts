import { Request, Response, NextFunction } from 'express';
import * as approvalService from './approval.service';

export async function getApprovalQueue(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const section = req.query.section as string | undefined;
    const queue = await approvalService.getApprovalQueue(hospitalId, section);
    res.json({ success: true, data: queue });
  } catch (error) {
    next(error);
  }
}

export async function postApproveOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;

    const report = await approvalService.approveOrderReport(hospitalId, userId, orderId, req.body);
    res.json({ success: true, data: report });
  } catch (error) {
    next(error);
  }
}

export async function postApproveBatch(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const { orderIds } = req.body;

    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'orderIds array is required' });
      return;
    }

    const result = await approvalService.batchApproveReports(hospitalId, userId, orderIds);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function postReturnOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;
    const reason = req.body.reason || req.body.comment || req.body.notes;

    if (!reason) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Return reason is required' });
      return;
    }

    const returned = await approvalService.returnOrderToTechnician(hospitalId, userId, orderId, reason);
    res.json({ success: true, data: returned });
  } catch (error) {
    next(error);
  }
}

export async function postRequestAddon(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;
    const testCode = req.body.testCode || req.body.serviceCode;
    const reason = req.body.reason || req.body.comment || req.body.notes;

    if (!testCode || !reason) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'testCode and reason are required' });
      return;
    }

    const addon = await approvalService.requestAddonTest(hospitalId, userId, orderId, testCode, reason);
    res.status(201).json({ success: true, data: addon });
  } catch (error) {
    next(error);
  }
}

export async function postAmendReport(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const reportId = req.params.id as string;
    const reason = req.body.reason || req.body.comment || req.body.notes;

    if (!reason) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Amendment reason is required' });
      return;
    }

    const newDraft = await approvalService.amendReport(hospitalId, userId, reportId, reason);
    res.status(201).json({ success: true, data: newDraft });
  } catch (error) {
    next(error);
  }
}

export async function postReleaseToPatient(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const reportId = req.params.id as string;

    const released = await approvalService.releaseRestrictedToPatient(hospitalId, userId, reportId);
    res.json({ success: true, data: released });
  } catch (error) {
    next(error);
  }
}
