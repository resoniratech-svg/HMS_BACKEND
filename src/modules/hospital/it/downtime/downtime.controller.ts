import { Request, Response } from 'express';
import * as downtimeService from './downtime.service';
import type { DowntimeReason } from './downtime.schemas';

export async function scheduleDowntime(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const branchId = (req as any).branchId || null;

  const result = await downtimeService.scheduleDowntime(
    hospitalId,
    actorId,
    {
      reason: req.body.reason as DowntimeReason,
      scheduledStart: new Date(req.body.scheduledStart),
      expectedEnd: new Date(req.body.expectedEnd),
      areaIds: req.body.areaIds,
      description: req.body.description,
    },
    branchId,
  );

  res.status(201).json({ success: true, data: result });
}

export async function declareDowntime(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const branchId = (req as any).branchId || null;

  const result = await downtimeService.declareDowntime(
    hospitalId,
    actorId,
    {
      reason: req.body.reason as DowntimeReason,
      areaIds: req.body.areaIds,
      description: req.body.description,
    },
    branchId,
  );

  res.status(201).json({ success: true, data: result });
}

export async function startDowntime(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const downtimeId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;

  const result = await downtimeService.startDowntime(hospitalId, downtimeId, actorId);
  res.json({ success: true, data: result });
}

export async function addTimelineNote(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const downtimeId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;

  const result = await downtimeService.addTimelineNote(hospitalId, downtimeId, req.body.text, actorId);
  res.json({ success: true, data: result });
}

export async function endDowntime(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const downtimeId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;

  const result = await downtimeService.endDowntime(
    hospitalId,
    downtimeId,
    actorId,
    req.body.backEntryHours,
    req.body.note,
  );

  res.json({ success: true, data: result });
}

export async function closeBackEntry(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const downtimeId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;

  const result = await downtimeService.closeBackEntry(hospitalId, downtimeId, actorId, {
    createIncident: req.body.createIncident,
    incidentSummary: req.body.incidentSummary,
  });

  res.json({ success: true, data: result });
}

export async function cancelDowntime(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const downtimeId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;

  const result = await downtimeService.cancelDowntime(hospitalId, downtimeId, actorId);
  res.json({ success: true, data: result });
}

export async function getActiveDowntime(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const branchId = (req as any).branchId || null;

  const result = await downtimeService.getActiveDowntime(hospitalId, branchId);
  res.json({ success: true, data: result });
}

export async function listDowntimeEvents(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const from = req.query.from ? new Date(req.query.from as string) : undefined;
  const to = req.query.to ? new Date(req.query.to as string) : undefined;

  const result = await downtimeService.listDowntimeEvents(hospitalId, {
    from,
    to,
    status: req.query.status as string,
    kind: req.query.kind as string,
    page: req.query.page ? Number(req.query.page) : undefined,
    limit: req.query.limit ? Number(req.query.limit) : undefined,
  });

  res.json({ success: true, ...result });
}

export async function getDowntimeById(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const downtimeId = req.params.id as string;

  const result = await downtimeService.getDowntimeById(hospitalId, downtimeId);
  res.json({ success: true, data: result });
}

export async function getDowntimePrintouts(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const result = await downtimeService.getDowntimePrintouts(hospitalId);
  res.json({ success: true, data: result });
}

export async function getDowntimeSummaryPdf(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const downtimeId = req.params.id as string;

  const pdfBuffer = await downtimeService.generateDowntimeSummaryPdf(hospitalId, downtimeId);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="downtime-summary-${downtimeId}.pdf"`);
  res.send(pdfBuffer);
}

export async function recordReadinessCheck(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;

  const result = await downtimeService.recordReadinessCheck(hospitalId, actorId, req.body);
  res.json({ success: true, data: result });
}
