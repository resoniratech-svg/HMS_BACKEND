import { Request, Response, NextFunction } from 'express';
import { TaxLedgersService } from './taxLedgers.service';
import {
  GstRegisterQuerySchema,
  TdsRegisterQuerySchema,
  DayBookQuerySchema,
  TaxExportSchema,
} from './taxLedgers.schemas';

export class TaxLedgersController {
  static async getGstRegister(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const query = GstRegisterQuerySchema.parse(req.query);

      const result = await TaxLedgersService.getGstRegister(hospitalId, query);
      res.json({
        success: true,
        summary: result.summary,
        data: result.records,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }

  static async getTdsRegister(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const query = TdsRegisterQuerySchema.parse(req.query);

      const result = await TaxLedgersService.getTdsRegister(hospitalId, query);
      res.json({
        success: true,
        summary: result.summary,
        data: result.records,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }

  static async getDayBook(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const query = DayBookQuerySchema.parse(req.query);

      const result = await TaxLedgersService.getDayBook(hospitalId, query);
      res.json({
        success: true,
        summary: result.summary,
        data: result.records,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }

  static async exportAccounting(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const input = TaxExportSchema.parse(req.body);

      const result = await TaxLedgersService.exportAccounting(hospitalId, input);

      if (req.query.download === 'true') {
        const ext = result.format === 'tally_xml' ? 'xml' : 'csv';
        res.setHeader('Content-Type', result.contentType);
        res.setHeader('Content-Disposition', `attachment; filename="${input.type}_export.${ext}"`);
        return res.send(result.content);
      }

      res.json({
        success: true,
        format: result.format,
        content: result.content,
      });
    } catch (err) {
      next(err);
    }
  }
}
