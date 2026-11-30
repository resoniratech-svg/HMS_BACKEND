import { Request, Response, NextFunction } from 'express';
import * as specialPatientsService from './specialPatients.service';
import {
  listMlcQuerySchema,
  updatePoliceIntimationSchema,
  recordPoliceVisitSchema,
  updateMlcStatusSchema,
  listVipQuerySchema,
  addVipNoteSchema,
  listDeathsQuerySchema,
  updateDeathChecklistSchema,
  listAbscondedQuerySchema,
  recordAbscondedPoliceIntimationSchema,
} from './specialPatients.schemas';

// =================== MLC CONTROLLERS ===================

export async function listMlc(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const query = listMlcQuerySchema.parse(req.query);

    const data = await specialPatientsService.listMlcEncounters(hospitalId, query, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getMlcDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;

    const data = await specialPatientsService.getMlcEncounterById(hospitalId, encounterId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function updatePoliceIntimation(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const modShiftId = (req as any).modShift?.id ?? null;
    const encounterId = req.params.encounterId as string;

    const input = updatePoliceIntimationSchema.parse(req.body);
    const data = await specialPatientsService.updatePoliceIntimation(
      hospitalId,
      encounterId,
      input,
      { userId, modShiftId },
    );
    res.json({ success: true, data, message: 'Police intimation details updated successfully' });
  } catch (error) {
    next(error);
  }
}

export async function recordPoliceVisit(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const name = (req as any).user?.name;
    const modShiftId = (req as any).modShift?.id ?? null;
    const encounterId = req.params.encounterId as string;

    const input = recordPoliceVisitSchema.parse(req.body);
    const data = await specialPatientsService.recordPoliceVisit(
      hospitalId,
      encounterId,
      input,
      { userId, modShiftId, name },
    );
    res.json({ success: true, data, message: 'Police visit recorded successfully' });
  } catch (error) {
    next(error);
  }
}

export async function updateMlcStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const modShiftId = (req as any).modShift?.id ?? null;
    const encounterId = req.params.encounterId as string;

    const input = updateMlcStatusSchema.parse(req.body);
    const data = await specialPatientsService.updateMlcStatus(
      hospitalId,
      encounterId,
      input,
      { userId, modShiftId },
    );
    res.json({ success: true, data, message: 'MLC status updated successfully' });
  } catch (error) {
    next(error);
  }
}

// =================== VIP CONTROLLERS ===================

export async function listVip(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const query = listVipQuerySchema.parse(req.query);

    const data = await specialPatientsService.listVipEncounters(hospitalId, query, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function addVipNote(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const modShiftId = (req as any).modShift?.id ?? null;
    const encounterId = req.params.encounterId as string;

    const input = addVipNoteSchema.parse(req.body);
    const data = await specialPatientsService.addVipNote(
      hospitalId,
      encounterId,
      input,
      { userId, modShiftId },
    );
    res.json({ success: true, data, message: 'VIP note logged successfully' });
  } catch (error) {
    next(error);
  }
}

// =================== DEATHS CONTROLLERS ===================

export async function listDeaths(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const query = listDeathsQuerySchema.parse(req.query);

    const data = await specialPatientsService.listDeaths(hospitalId, query, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function updateDeathChecklist(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const modShiftId = (req as any).modShift?.id ?? null;
    const encounterId = req.params.encounterId as string;

    const input = updateDeathChecklistSchema.parse(req.body);
    const data = await specialPatientsService.updateDeathChecklist(
      hospitalId,
      encounterId,
      input,
      { userId, modShiftId },
    );
    res.json({ success: true, data, message: 'Mortuary and death checklist updated successfully' });
  } catch (error) {
    next(error);
  }
}

// =================== LAMA / ABSCONDED CONTROLLERS ===================

export async function listAbsconded(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const query = listAbscondedQuerySchema.parse(req.query);

    const data = await specialPatientsService.listAbscondedEncounters(hospitalId, query, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function recordAbscondedPoliceIntimation(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const modShiftId = (req as any).modShift?.id ?? null;
    const encounterId = req.params.encounterId as string;

    const input = recordAbscondedPoliceIntimationSchema.parse(req.body);
    const data = await specialPatientsService.recordAbscondedPoliceIntimation(
      hospitalId,
      encounterId,
      input,
      { userId, modShiftId },
    );
    res.json({ success: true, data, message: 'Absconded patient police intimation recorded successfully' });
  } catch (error) {
    next(error);
  }
}
