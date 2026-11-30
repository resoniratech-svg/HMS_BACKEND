import { Request, Response, NextFunction } from 'express';
import * as devicesService from './devices.service';

export async function insertDeviceHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    const encounterId = req.params.encounterId as string;
    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await devicesService.insertPatientDevice(hospitalId, encounterId, userId, userRole, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function checkDeviceHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    const deviceId = req.params.deviceId as string;
    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await devicesService.recordDeviceSiteCheck(hospitalId, deviceId, userId, userRole, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function removeDeviceHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    const deviceId = req.params.deviceId as string;
    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await devicesService.removePatientDevice(hospitalId, deviceId, userId, userRole, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getDevicesHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const encounterId = req.params.encounterId as string;
    const status = req.query.status as string | undefined;
    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await devicesService.getPatientDevices(hospitalId, encounterId, status);
    res.json({ success: true, total: result.length, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordWoundHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    const encounterId = req.params.encounterId as string;
    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await devicesService.recordWoundAssessment(hospitalId, encounterId, userId, userRole, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function attachWoundPhotoHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const woundDeviceId = req.params.deviceId as string;
    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await devicesService.attachWoundPhoto(hospitalId, woundDeviceId, userId, req.body ?? {}, req.file);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
