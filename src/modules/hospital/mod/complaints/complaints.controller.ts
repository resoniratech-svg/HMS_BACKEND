import { Request, Response, NextFunction } from 'express';
import * as complaintsService from './complaints.service';
import {
  listComplaintsQuerySchema,
  registerComplaintSchema,
  resolveComplaintSchema,
  escalateComplaintSchema,
} from './complaints.schemas';

export async function listComplaints(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const query = listComplaintsQuerySchema.parse(req.query);

    const data = await complaintsService.listComplaints(hospitalId, query, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getComplaintDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const complaintId = req.params.complaintId as string;

    const data = await complaintsService.getComplaintById(hospitalId, complaintId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function registerComplaint(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const branchId = (req as any).branchId;
    const modShiftId = (req as any).modShift?.id ?? null;

    const input = registerComplaintSchema.parse(req.body);
    const data = await complaintsService.registerComplaint(
      hospitalId,
      input,
      { userId, modShiftId, branchId },
    );
    res.json({ success: true, data, message: 'Complaint registered successfully' });
  } catch (error) {
    next(error);
  }
}

export async function resolveComplaint(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const modShiftId = (req as any).modShift?.id ?? null;
    const complaintId = req.params.complaintId as string;

    const input = resolveComplaintSchema.parse(req.body);
    const data = await complaintsService.resolveComplaint(
      hospitalId,
      complaintId,
      input,
      { userId, modShiftId },
    );
    res.json({ success: true, data, message: 'Complaint resolved successfully' });
  } catch (error) {
    next(error);
  }
}

export async function escalateComplaint(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const modShiftId = (req as any).modShift?.id ?? null;
    const complaintId = req.params.complaintId as string;

    const input = escalateComplaintSchema.parse(req.body);
    const data = await complaintsService.escalateComplaint(
      hospitalId,
      complaintId,
      input,
      { userId, modShiftId },
    );
    res.json({ success: true, data, message: 'Complaint escalated successfully' });
  } catch (error) {
    next(error);
  }
}
