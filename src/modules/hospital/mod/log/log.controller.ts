import { Request, Response, NextFunction } from 'express';
import * as logService from './log.service';
import { listModLogQuerySchema, exportModLogQuerySchema } from './log.schemas';
import { writeModLog } from '../../core/mod-log.service';

export async function createLogNote(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const shiftId = (req as any).modShift?.id;
    const { title, note, description, area, entryType } = req.body;

    const entry = await writeModLog({
      hospitalId,
      modShiftId: shiftId || null,
      entryType: entryType || 'note',
      title: title || 'Operational Note',
      description: description || note || '',
      area: area || null,
      createdBy: userId,
    });

    res.status(201).json({ success: true, data: { ...entry, id: entry.id.toString() } });
  } catch (error) {
    next(error);
  }
}

export async function listLogEntries(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const query = listModLogQuerySchema.parse(req.query);

    const data = await logService.listLogEntries(hospitalId, query, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getLogEntryDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const id = req.params.id as string;

    const data = await logService.getLogEntryById(hospitalId, id);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function exportLogAsCsv(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const query = exportModLogQuerySchema.parse(req.query);

    const csvData = await logService.exportLogAsCsv(hospitalId, query);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=mod-log-${Date.now()}.csv`);
    res.status(200).send(csvData);
  } catch (error) {
    next(error);
  }
}

export async function exportLogAsPdf(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const query = exportModLogQuerySchema.parse(req.query);

    const pdfBuffer = await logService.exportLogAsPdf(hospitalId, query);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=mod-log-${Date.now()}.pdf`);
    res.status(200).send(pdfBuffer);
  } catch (error) {
    next(error);
  }
}
