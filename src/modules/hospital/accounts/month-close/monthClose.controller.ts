import { Request, Response, NextFunction } from 'express';
import { MonthCloseService } from './monthClose.service';
import { MonthChecklistSchema, MonthLockSchema, MonthHistorySchema } from './monthClose.schemas';

export class MonthCloseController {
  static async getChecklist(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const input = MonthChecklistSchema.parse(req.query);

      const result = await MonthCloseService.getChecklist(hospitalId, input);
      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  static async lockMonth(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const actorId = req.user?.sub || 'system';
      const input = MonthLockSchema.parse(req.body);

      const result = await MonthCloseService.lockMonth(hospitalId, input, actorId);
      res.status(201).json({
        success: true,
        message: result.message,
        data: result.accountClose,
      });
    } catch (err) {
      next(err);
    }
  }

  static async getHistory(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const query = MonthHistorySchema.parse(req.query);

      const result = await MonthCloseService.getHistory(hospitalId, query);
      res.json({
        success: true,
        data: result.history,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
}
