import { Request, Response, NextFunction } from 'express';
import * as approvalsService from './approvals.service';

function param(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? val[0] : (val ?? '');
}

export async function listApprovals(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const query = {
      status: req.query.status as string | undefined,
      approvalType: req.query.approvalType as string | undefined,
      branchId: (req.query.branchId as string | undefined) ?? (req.branchId ?? undefined),
      search: req.query.search as string | undefined,
      fromDate: req.query.fromDate as string | undefined,
      toDate: req.query.toDate as string | undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    };
    const result = await approvalsService.listApprovals(hospitalId, query, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getApproval(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const approval = await approvalsService.getApprovalById(hospitalId, param(req, 'id'));
    res.json({ success: true, data: approval });
  } catch (err) {
    next(err);
  }
}

export async function requestApproval(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actor = {
      sub: req.hospitalUser!.sub,
      role: req.hospitalUser!.role,
      branchId: req.branchId ?? undefined,
    };
    const data = {
      ...req.body,
      branchId: req.body.branchId ?? (req.branchId ?? undefined),
    };
    const approval = await approvalsService.requestApproval(hospitalId, data, actor);
    res.status(201).json({ success: true, data: approval });
  } catch (err) {
    next(err);
  }
}

export async function decideApproval(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actor = {
      sub: req.hospitalUser!.sub,
      role: req.hospitalUser!.role,
    };
    const { decision, comment } = req.body;
    const updated = await approvalsService.decideApproval(hospitalId, param(req, 'id'), decision, comment, actor);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function delegateApproval(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const updated = await approvalsService.delegateApproval(hospitalId, param(req, 'id'), req.body, actorId);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function delegateAuthority(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const result = await approvalsService.delegateAuthority(hospitalId, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listDelegations(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const delegations = await approvalsService.listDelegations(hospitalId, userId);
    res.json({ success: true, data: delegations });
  } catch (err) {
    next(err);
  }
}

export async function getApprovalSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const summary = await approvalsService.getApprovalSummary(hospitalId);
    res.json({ success: true, data: summary });
  } catch (err) {
    next(err);
  }
}
