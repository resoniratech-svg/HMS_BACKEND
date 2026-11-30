import { Request, Response, NextFunction } from 'express';
import { createIncident, reviewIncident, getIncidents, getIncidentById } from './incidents.service';

export async function createIncidentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await createIncident(
      hospitalId,
      userId,
      userRole,
      req.body,
    );

    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function reviewIncidentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const incidentId = (req.params.incidentId || req.params.id) as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await reviewIncident(
      hospitalId,
      incidentId,
      userId,
      userRole,
      req.body,
    );

    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getIncidentsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const { incidentType, harmLevel, status, mine } = req.query as Record<string, string | undefined>;

    const reportedBy = mine === 'true' ? userId : undefined;
    const incidents = await getIncidents(hospitalId, { incidentType, harmLevel, status, reportedBy }, { userId });
    res.json({ success: true, data: incidents });
  } catch (err) {
    next(err);
  }
}

export async function getIncidentByIdHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const incidentId = (req.params.id || req.params.incidentId) as string;
    const userId = (req as any).user?.sub;

    const incident = await getIncidentById(hospitalId, incidentId, { userId });
    res.json({ success: true, data: incident });
  } catch (err) {
    next(err);
  }
}

