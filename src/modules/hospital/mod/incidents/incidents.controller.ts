import { Request, Response, NextFunction } from 'express';
import * as incidentsService from './incidents.service';
import {
  listIncidentsQuerySchema,
  reportIncidentSchema,
  escalateIncidentSchema,
  closeIncidentSchema,
} from './incidents.schemas';

export async function listIncidents(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const query = listIncidentsQuerySchema.parse(req.query);

    const data = await incidentsService.listIncidents(hospitalId, query, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getIncidentDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const incidentId = req.params.incidentId as string;

    const data = await incidentsService.getIncidentById(hospitalId, incidentId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function reportIncident(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const branchId = (req as any).branchId;
    const modShiftId = (req as any).modShift?.id ?? null;

    const input = reportIncidentSchema.parse(req.body);
    const data = await incidentsService.reportIncident(
      hospitalId,
      input,
      { userId, modShiftId, branchId },
    );
    res.json({ success: true, data, message: 'Incident reported successfully' });
  } catch (error) {
    next(error);
  }
}

export async function escalateIncident(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const modShiftId = (req as any).modShift?.id ?? null;
    const incidentId = req.params.incidentId as string;

    const input = escalateIncidentSchema.parse(req.body);
    const data = await incidentsService.escalateIncident(
      hospitalId,
      incidentId,
      input,
      { userId, modShiftId },
    );
    res.json({ success: true, data, message: 'Incident escalated successfully' });
  } catch (error) {
    next(error);
  }
}

export async function closeIncident(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const modShiftId = (req as any).modShift?.id ?? null;
    const incidentId = req.params.incidentId as string;

    const input = closeIncidentSchema.parse(req.body);
    const data = await incidentsService.closeIncident(
      hospitalId,
      incidentId,
      input,
      { userId, modShiftId },
    );
    res.json({ success: true, data, message: 'Incident closed successfully' });
  } catch (error) {
    next(error);
  }
}
