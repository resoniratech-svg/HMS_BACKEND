import { Request, Response, NextFunction } from 'express';
import * as service from './inspections.service';

export async function listCompliance(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const branchId = req.branchId ?? undefined;
    const query = {
      type: req.query.type as string | undefined,
      category: req.query.category as string | undefined,
      status: req.query.status as string | undefined,
      departmentId: req.query.departmentId as string | undefined,
      search: req.query.search as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    };

    const result = await service.listComplianceRecords(hospitalId, query, branchId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function createCompliance(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const branchId = req.branchId ?? undefined;

    const record = await service.createComplianceRecord(hospitalId, req.body, actorId, branchId);
    res.status(201).json({ success: true, data: record });
  } catch (err) {
    next(err);
  }
}

export async function getCompliance(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;

    const record = await service.getComplianceRecord(hospitalId, id);
    res.json({ success: true, data: record });
  } catch (err) {
    next(err);
  }
}

export async function updateCompliance(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const updated = await service.updateComplianceRecord(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function addAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const updated = await service.addAttachment(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function createActionItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const task = await service.createActionItem(hospitalId, id, req.body, actorId);
    res.status(201).json({ success: true, data: task });
  } catch (err) {
    next(err);
  }
}

export async function closeCompliance(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const updated = await service.closeComplianceRecord(hospitalId, id, actorId, req.body.comment);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function exportCompliance(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const buffer = await service.exportComplianceRecords(hospitalId);

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="compliance_records.xlsx"',
    );
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function printCompliance(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;

    const buffer = await service.printComplianceRecord(hospitalId, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="compliance_${id}.pdf"`,
    );
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}
