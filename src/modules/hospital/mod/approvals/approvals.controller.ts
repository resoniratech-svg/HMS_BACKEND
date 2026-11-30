import { Request, Response, NextFunction } from 'express';
import * as approvalsService from './approvals.service';
import {
  listApprovalsQuerySchema,
  decideApprovalSchema,
  forwardApprovalSchema,
} from './approvals.schemas';

export async function listPendingApprovals(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const userId = (req as any).user?.sub;
    const query = listApprovalsQuerySchema.parse(req.query);

    const data = await approvalsService.listApprovals(hospitalId, query, branchId, userId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getApprovalDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const approvalId = req.params.approvalId as string;

    const data = await approvalsService.getApprovalById(hospitalId, approvalId, userId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function decideApproval(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const modShiftId = (req as any).modShift?.id ?? null;
    const role = (req as any).user?.role;
    const approvalId = req.params.approvalId as string;

    const input = decideApprovalSchema.parse(req.body);
    const data = await approvalsService.decideModApproval(
      hospitalId,
      approvalId,
      input,
      { userId, modShiftId, role },
    );
    res.json({ success: true, data, message: 'Approval decided successfully' });
  } catch (error) {
    next(error);
  }
}

export async function forwardApproval(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const modShiftId = (req as any).modShift?.id ?? null;
    const role = (req as any).user?.role;
    const approvalId = req.params.approvalId as string;

    const input = forwardApprovalSchema.parse(req.body);
    const data = await approvalsService.forwardModApproval(
      hospitalId,
      approvalId,
      input,
      { userId, modShiftId, role },
    );
    res.json({ success: true, data, message: 'Approval forwarded to Hospital Admin successfully' });
  } catch (error) {
    next(error);
  }
}
