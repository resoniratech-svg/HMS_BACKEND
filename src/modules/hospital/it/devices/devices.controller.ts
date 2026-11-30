import { Request, Response, NextFunction } from 'express';
import { DevicesService } from './devices.service';
import {
  CreateDeviceSchema,
  UpdateDeviceSchema,
  MoveDeviceSchema,
  IssueDeviceSchema,
  ReturnDeviceSchema,
  ChangeDeviceStatusSchema,
  SendToRepairSchema,
  ReturnFromRepairSchema,
  RetireDeviceSchema,
  FilterDevicesSchema,
} from './devices.schemas';

export class DevicesController {
  static async listDevices(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const filters = FilterDevicesSchema.parse(req.query);
      const data = await DevicesService.listDevices(hospitalId, filters);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async getDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const data = await DevicesService.getDeviceById(hospitalId, req.params.id as string);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async createDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = CreateDeviceSchema.parse(req.body);
      const data = await DevicesService.createDevice(hospitalId, body, actorId);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async updateDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = UpdateDeviceSchema.parse(req.body);
      const data = await DevicesService.updateDevice(hospitalId, req.params.id as string, body, actorId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async moveDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = MoveDeviceSchema.parse(req.body);
      const data = await DevicesService.moveDevice(hospitalId, req.params.id as string, body, actorId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async issueDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = IssueDeviceSchema.parse(req.body);
      const data = await DevicesService.issueDevice(hospitalId, req.params.id as string, body, actorId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async returnDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = ReturnDeviceSchema.parse(req.body);
      const data = await DevicesService.returnDevice(hospitalId, req.params.id as string, body, actorId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async changeStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = ChangeDeviceStatusSchema.parse(req.body);
      const data = await DevicesService.changeStatus(hospitalId, req.params.id as string, body, actorId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async sendToRepair(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = SendToRepairSchema.parse(req.body);
      const data = await DevicesService.sendToRepair(hospitalId, req.params.id as string, body, actorId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async returnFromRepair(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = ReturnFromRepairSchema.parse(req.body);
      const data = await DevicesService.returnFromRepair(hospitalId, req.params.id as string, body, actorId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async retireDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = RetireDeviceSchema.parse(req.body);
      const data = await DevicesService.retireDevice(hospitalId, req.params.id as string, body, actorId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async attachDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const file = req.file;

      if (!file) {
        res.status(400).json({ success: false, code: 'FILE_REQUIRED', message: 'No file uploaded' });
        return;
      }

      const doc = {
        name: req.body.name || file.originalname,
        url: `/uploads/${file.filename}`,
        size: file.size,
        mimeType: file.mimetype,
      };

      const data = await DevicesService.attachDocument(hospitalId, req.params.id as string, doc, actorId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async getHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const device = await DevicesService.getDeviceById(hospitalId, req.params.id as string);
      res.json({ success: true, data: device.history });
    } catch (err) {
      next(err);
    }
  }

  static async importExcel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;

      if (!req.file || !req.file.buffer) {
        res.status(400).json({ success: false, code: 'FILE_REQUIRED', message: 'Excel file is required' });
        return;
      }

      const data = await DevicesService.parseExcelImport(hospitalId, req.file.buffer, actorId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async confirmImport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const data = await DevicesService.confirmExcelImport(hospitalId, req.params.id as string, actorId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async getExitCollections(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const data = await DevicesService.getExitCollections(hospitalId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async completeExitCollection(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const data = await DevicesService.completeExitCollection(hospitalId, req.params.employeeId as string, actorId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async exportExcel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const filters = FilterDevicesSchema.parse(req.query);
      const buffer = await DevicesService.exportDevicesExcel(hospitalId, filters);

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="devices-export.xlsx"');
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }

  static async downloadTemplate(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const buffer = await DevicesService.generateImportTemplate();

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="devices-import-template.xlsx"');
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
}
