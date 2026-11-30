import { Request, Response, NextFunction } from 'express';
import * as equipmentService from './equipment.service';

export async function listProcedures(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const { modality, query } = req.query;
    const procedures = await equipmentService.listProcedures(
      hospitalId,
      modality ? String(modality) : undefined,
      query ? String(query) : undefined,
    );
    res.json({ success: true, data: procedures });
  } catch (err) {
    next(err);
  }
}

export async function getProcedure(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const identifier = String(req.params.id || req.params.code);
    const procedure = await equipmentService.getProcedureByCode(hospitalId, identifier);
    res.json({ success: true, data: procedure });
  } catch (err) {
    next(err);
  }
}

export async function createProcedure(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const created = await equipmentService.createLocalProcedure(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
}

export async function updateProcedure(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const identifier = String(req.params.id || req.params.code);
    const updated = await equipmentService.updateHospitalProcedure(hospitalId, userId, identifier, req.body);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function createRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const branchId = (req as any).branchId ?? req.body.branchId;
    const room = await equipmentService.createImagingRoom(hospitalId, userId, { ...req.body, branchId });
    res.status(201).json({ success: true, data: room });
  } catch (err) {
    next(err);
  }
}

export async function listRooms(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const branchId = (req as any).branchId ?? req.query.branchId;
    const rooms = await equipmentService.listImagingRooms(
      hospitalId,
      branchId ? String(branchId) : undefined,
    );
    res.json({ success: true, data: rooms });
  } catch (err) {
    next(err);
  }
}

export async function getRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = String(req.params.id);
    const room = await equipmentService.getImagingRoom(hospitalId, id);
    res.json({ success: true, data: room });
  } catch (err) {
    next(err);
  }
}

export async function updateRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const id = String(req.params.id);
    const updated = await equipmentService.updateImagingRoom(hospitalId, userId, id, req.body);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function postMachineDown(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const id = String(req.params.id);
    const code = String(req.params.code);
    const reason = req.body.reason || req.body.down_reason;
    const result = await equipmentService.markMachineDown(hospitalId, userId, id, code, reason);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postMachineUp(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const id = String(req.params.id);
    const code = String(req.params.code);
    const result = await equipmentService.markMachineUp(hospitalId, userId, id, code);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getAffectedBookings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = String(req.params.id);
    const bookings = await equipmentService.getAffectedBookings(hospitalId, id);
    res.json({ success: true, data: bookings });
  } catch (err) {
    next(err);
  }
}

export async function recordStartupCheck(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? (req as any).hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? (req as any).user?.id ?? 'system';
    const machineCode = String(req.params.code);
    const result = await equipmentService.recordStartupCheck(hospitalId, userId, machineCode, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordQualityCheck(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? (req as any).hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? (req as any).user?.id ?? 'system';
    const machineCode = String(req.params.code);
    const result = await equipmentService.recordQualityCheck(hospitalId, userId, machineCode, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordKitCheck(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? (req as any).hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? (req as any).user?.id ?? 'system';
    const result = await equipmentService.recordKitCheck(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function logEquipment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? (req as any).hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const result = await equipmentService.logEquipmentEntry(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getEquipmentLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? (req as any).hospitalId ?? req.user?.hospitalId;
    const machine = req.query.machine || req.query.machine_code || req.query.analyserCode;
    const entry_type = req.query.entry_type || req.query.entryType;
    const from = req.query.from || req.query.startDate;
    const to = req.query.to || req.query.endDate;
    const logs = await equipmentService.getEquipmentLogs(hospitalId, {
      machine: machine ? String(machine) : undefined,
      from: from ? String(from) : undefined,
      to: to ? String(to) : undefined,
      entry_type: entry_type ? String(entry_type) : undefined,
    });
    res.json({ success: true, data: logs });
  } catch (err) {
    next(err);
  }
}
