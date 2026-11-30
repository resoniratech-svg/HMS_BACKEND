import { Request, Response } from 'express';
import * as surgeryService from './surgery.service';

export async function postBookSurgery(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const result = await surgeryService.bookSurgery(hospitalId, userId, req.body);
    return res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}

export async function getSurgeries(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const { date, otRoomId, status, patientId } = req.query;
    const result = await surgeryService.listSurgeries(hospitalId, {
      date: date as string,
      otRoomId: otRoomId as string,
      status: status as string,
      patientId: patientId as string,
    });
    return res.json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}

export async function getSurgery(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const id = req.params.id as string;
    const result = await surgeryService.getSurgeryDetails(hospitalId, id);
    return res.json({ success: true, data: result });
  } catch (error: any) {
    return res.status(404).json({ error: error.message });
  }
}

export async function patchSurgeryStatus(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const id = req.params.id as string;
    const result = await surgeryService.updateSurgeryStatus(hospitalId, id, userId, req.body);
    return res.json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}

export async function postPacNote(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user?.role || 'anaesthetist';
    const id = req.params.id as string;
    const result = await surgeryService.recordPacNote(
      hospitalId,
      id,
      userId,
      userRole,
      req.body,
    );
    return res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}

export async function postChecklistStep(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user?.role || 'surgeon';
    const id = req.params.id as string;
    const result = await surgeryService.recordChecklistStep(
      hospitalId,
      id,
      userId,
      userRole,
      req.body,
    );
    return res.json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}

export async function postOperationNote(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user?.role || 'primary_surgeon';
    const id = req.params.id as string;
    const result = await surgeryService.recordOperationNote(
      hospitalId,
      id,
      userId,
      userRole,
      req.body,
    );
    return res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}

export async function postAnaesthesiaRecord(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user?.role || 'anaesthetist';
    const id = req.params.id as string;
    const result = await surgeryService.recordAnaesthesiaRecord(
      hospitalId,
      id,
      userId,
      userRole,
      req.body,
    );
    return res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}
