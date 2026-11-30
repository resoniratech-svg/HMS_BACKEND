import { Request, Response, NextFunction } from 'express';
import * as setupService from './setup.service';

function param(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? val[0] : (val ?? '');
}

function resolveBranchId(req: Request): string | undefined {
  return (req.query.branchId as string | undefined) ?? (req.branchId ?? undefined);
}

// ─── Settings ──────────────────────────────────────────────────────────────

export async function getAllSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await setupService.getAllSettings(hospitalId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getSection(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const section = param(req, 'section');
    const result = await setupService.getSettingSection(hospitalId, section);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function updateSection(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const section = param(req, 'section');
    const result = await setupService.updateSettingSection(hospitalId, section, req.body.data ?? req.body, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function resetSection(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const section = param(req, 'section');
    const result = await setupService.resetSettingSection(hospitalId, section, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function previewNumbering(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await setupService.previewNumbering(hospitalId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function testEscalation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const alertType = req.body.alertType ?? 'critical_lab_value';
    const result = await setupService.testEscalation(hospitalId, alertType, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function testNotification(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const { channel, target } = req.body;
    const result = await setupService.testNotification(hospitalId, channel, target, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// ─── Locations ─────────────────────────────────────────────────────────────

export async function listLocations(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = {
      type: req.query.type as string | undefined,
      parentId: req.query.parentId as string | undefined,
      branchId: resolveBranchId(req),
      status: req.query.status as string | undefined,
      search: req.query.search as string | undefined,
    };
    const locations = await setupService.listLocations(hospitalId, query);
    res.json({ success: true, data: locations });
  } catch (err) {
    next(err);
  }
}

export async function getLocation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const location = await setupService.getLocationById(hospitalId, param(req, 'id'));
    res.json({ success: true, data: location });
  } catch (err) {
    next(err);
  }
}

export async function createLocation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const data = {
      ...req.body,
      branchId: req.body.branchId ?? resolveBranchId(req),
    };
    const location = await setupService.createLocation(hospitalId, data, userId);
    res.status(201).json({ success: true, data: location });
  } catch (err) {
    next(err);
  }
}

export async function updateLocation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const location = await setupService.updateLocation(hospitalId, param(req, 'id'), req.body, userId);
    res.json({ success: true, data: location });
  } catch (err) {
    next(err);
  }
}

export async function updateLocationStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const location = await setupService.updateLocationStatus(hospitalId, param(req, 'id'), req.body.status, userId);
    res.json({ success: true, data: location });
  } catch (err) {
    next(err);
  }
}

export async function bulkCreateBeds(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const beds = await setupService.bulkCreateBeds(hospitalId, req.body, userId);
    res.status(201).json({ success: true, data: beds });
  } catch (err) {
    next(err);
  }
}

export async function blockBed(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const bed = await setupService.blockBed(hospitalId, param(req, 'id'), req.body, userId);
    res.json({ success: true, data: bed });
  } catch (err) {
    next(err);
  }
}

export async function unblockBed(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const bed = await setupService.unblockBed(hospitalId, param(req, 'id'), userId);
    res.json({ success: true, data: bed });
  } catch (err) {
    next(err);
  }
}

export async function getBedBoard(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const branchId = resolveBranchId(req);
    const board = await setupService.getBedBoard(hospitalId, branchId);
    res.json({ success: true, data: board });
  } catch (err) {
    next(err);
  }
}

export async function exportLocations(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const buffer = await setupService.exportLocations(hospitalId);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="locations-${Date.now()}.xlsx"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function importLocations(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    if (!req.file?.buffer) {
      res.status(400).json({ success: false, code: 'FILE_REQUIRED', message: 'Excel file is required' });
      return;
    }
    const result = await setupService.importLocations(hospitalId, req.file.buffer, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// ─── Departments ───────────────────────────────────────────────────────────

export async function listDepartments(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = {
      deptType: req.query.deptType as string | undefined,
      branchId: resolveBranchId(req),
      status: req.query.status as string | undefined,
      search: req.query.search as string | undefined,
    };
    const departments = await setupService.listDepartments(hospitalId, query);
    res.json({ success: true, data: departments });
  } catch (err) {
    next(err);
  }
}

export async function getDepartment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const department = await setupService.getDepartmentById(hospitalId, param(req, 'id'));
    res.json({ success: true, data: department });
  } catch (err) {
    next(err);
  }
}

export async function createDepartment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const data = {
      ...req.body,
      branchId: req.body.branchId ?? resolveBranchId(req),
    };
    const department = await setupService.createDepartment(hospitalId, data, userId);
    res.status(201).json({ success: true, data: department });
  } catch (err) {
    next(err);
  }
}

export async function updateDepartment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const department = await setupService.updateDepartment(hospitalId, param(req, 'id'), req.body, userId);
    res.json({ success: true, data: department });
  } catch (err) {
    next(err);
  }
}

export async function updateDepartmentStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const department = await setupService.updateDepartmentStatus(hospitalId, param(req, 'id'), req.body.status, userId);
    res.json({ success: true, data: department });
  } catch (err) {
    next(err);
  }
}

export async function exportDepartments(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const buffer = await setupService.exportDepartments(hospitalId);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="departments-${Date.now()}.xlsx"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function importDepartments(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    if (!req.file?.buffer) {
      res.status(400).json({ success: false, code: 'FILE_REQUIRED', message: 'Excel file is required' });
      return;
    }
    const result = await setupService.importDepartments(hospitalId, req.file.buffer, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// ─── Print Templates ───────────────────────────────────────────────────────

export async function listPrintTemplates(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const templates = await setupService.listPrintTemplates(hospitalId);
    res.json({ success: true, data: templates });
  } catch (err) {
    next(err);
  }
}

export async function getPrintTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const template = await setupService.getPrintTemplate(hospitalId, param(req, 'code'));
    res.json({ success: true, data: template });
  } catch (err) {
    next(err);
  }
}

export async function updatePrintTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const template = await setupService.updatePrintTemplate(hospitalId, param(req, 'code'), req.body, userId);
    res.json({ success: true, data: template });
  } catch (err) {
    next(err);
  }
}

export async function previewPrintTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const sampleData = req.body.sampleData ?? req.body ?? {};
    const preview = await setupService.previewPrintTemplate(hospitalId, param(req, 'code'), sampleData);
    res.json({ success: true, data: preview });
  } catch (err) {
    next(err);
  }
}

export async function resetPrintTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const result = await setupService.resetPrintTemplate(hospitalId, param(req, 'code'), userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// ─── Setup Wizard ──────────────────────────────────────────────────────────

export async function getWizardProgress(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await setupService.getSettingSection(hospitalId, 'setup_wizard');
    res.json({
      success: true,
      data: {
        steps: result.value,
        version: result.version,
        updatedAt: result.updatedAt,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateWizardProgress(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const current = await setupService.getSettingSection(hospitalId, 'setup_wizard');
    const merged = { ...((current.value as object) ?? {}), ...req.body };
    const result = await setupService.updateSettingSection(hospitalId, 'setup_wizard', merged, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function completeWizard(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const current = await setupService.getSettingSection(hospitalId, 'setup_wizard');
    const merged = { ...((current.value as object) ?? {}), is_completed: true, completedAt: new Date().toISOString() };
    const result = await setupService.updateSettingSection(hospitalId, 'setup_wizard', merged, userId);
    res.json({ success: true, data: result, message: 'Setup wizard marked as completed' });
  } catch (err) {
    next(err);
  }
}
