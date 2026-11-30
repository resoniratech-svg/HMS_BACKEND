import { Request, Response, NextFunction } from 'express';
import * as codesService from './codes.service';
import {
  listCodesQuerySchema,
  activateCodeSchema,
  recordResponderSchema,
  deactivateCodeSchema,
  declareMassCasualtySchema,
  deactivateMassCasualtySchema,
} from './codes.schemas';

export async function listCodes(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const query = listCodesQuerySchema.parse(req.query);

    const data = await codesService.listCodes(hospitalId, query, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getCodeDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const codeId = req.params.codeId as string;

    const data = await codesService.getCodeById(hospitalId, codeId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function activateEmergencyCode(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const branchId = (req as any).branchId;
    const modShiftId = (req as any).modShift?.id ?? null;

    const input = activateCodeSchema.parse(req.body);
    const data = await codesService.activateEmergencyCode(
      hospitalId,
      input,
      { userId, modShiftId, branchId },
    );
    res.json({ success: true, data, message: 'Emergency code activated successfully' });
  } catch (error) {
    next(error);
  }
}

export async function recordResponder(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const codeId = req.params.codeId as string;

    const input = recordResponderSchema.parse(req.body);
    const data = await codesService.recordResponder(
      hospitalId,
      codeId,
      input,
      { userId },
    );
    res.json({ success: true, data, message: 'Responder arrival recorded successfully' });
  } catch (error) {
    next(error);
  }
}

export async function deactivateEmergencyCode(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const modShiftId = (req as any).modShift?.id ?? null;
    const codeId = req.params.codeId as string;

    const input = deactivateCodeSchema.parse(req.body);
    const data = await codesService.deactivateEmergencyCode(
      hospitalId,
      codeId,
      input,
      { userId, modShiftId },
    );
    res.json({ success: true, data, message: 'Emergency code deactivated and all-clear announced' });
  } catch (error) {
    next(error);
  }
}

export async function declareMassCasualty(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const branchId = (req as any).branchId;
    const modShiftId = (req as any).modShift?.id ?? null;

    const input = declareMassCasualtySchema.parse(req.body);
    const data = await codesService.declareMassCasualtyMode(
      hospitalId,
      input,
      { userId, modShiftId, branchId },
    );
    res.json({ success: true, data, message: 'Mass casualty mode declared successfully' });
  } catch (error) {
    next(error);
  }
}

export async function deactivateMassCasualty(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const modShiftId = (req as any).modShift?.id ?? null;

    const input = deactivateMassCasualtySchema.parse(req.body);
    const data = await codesService.deactivateMassCasualtyMode(
      hospitalId,
      input,
      { userId, modShiftId },
    );
    res.json({ success: true, data, message: 'Mass casualty mode stood down successfully' });
  } catch (error) {
    next(error);
  }
}

export async function getMassCasualtyStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;

    const data = await codesService.getMassCasualtyStatus(hospitalId, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}
