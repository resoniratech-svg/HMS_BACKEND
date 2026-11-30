import { Request, Response, NextFunction } from 'express';
import * as service from './mrd.service';

export async function listMrd(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const branchId = req.branchId ?? undefined;
    const query = {
      type: (req.query.type as string) || (req.query.entryType as string) || undefined,
      status: req.query.status as string | undefined,
      restricted: req.query.restricted as string | undefined,
      patientId: req.query.patientId as string | undefined,
      search: req.query.search as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    };

    const result = await service.listMrdEntries(hospitalId, query, branchId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function createMrd(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const branchId = req.branchId ?? undefined;

    const entry = await service.createMrdEntry(hospitalId, req.body, actorId, branchId);
    res.status(201).json({ success: true, data: entry });
  } catch (err) {
    next(err);
  }
}

export async function getMrd(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;

    const entry = await service.getMrdEntry(hospitalId, id);
    res.json({ success: true, data: entry });
  } catch (err) {
    next(err);
  }
}

export async function updateMrd(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const updated = await service.updateMrdEntry(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function openRestrictedMrd(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const entry = await service.openRestrictedMrdRecord(
      hospitalId,
      id,
      req.body.reason,
      actorId,
    );
    res.json({ success: true, data: entry });
  } catch (err) {
    next(err);
  }
}

export async function completeMrd(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const entry = await service.completeMrdEntry(hospitalId, id, actorId);
    res.json({ success: true, data: entry });
  } catch (err) {
    next(err);
  }
}

export async function createDeficiency(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const result = await service.createDeficiency(hospitalId, id, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function uploadDocument(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const entry = await service.uploadMrdDocument(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: entry });
  } catch (err) {
    next(err);
  }
}

export async function issueCertificate(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;

    const cert = await service.issueCertificate(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: cert });
  } catch (err) {
    next(err);
  }
}

export async function printCertificate(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;

    const buffer = await service.printCertificate(hospitalId, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="certificate_${id}.pdf"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function createRecordRequest(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;

    const requestEntry = await service.createRecordRequest(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: requestEntry });
  } catch (err) {
    next(err);
  }
}

export async function releaseRecord(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;

    const entry = await service.releaseRecord(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: entry });
  } catch (err) {
    next(err);
  }
}

export async function exportRegister(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const kind = req.params.kind as 'birth' | 'death' | 'mlc';

    const buffer = await service.exportRegister(hospitalId, kind);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${kind}_register.xlsx"`,
    );
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}
