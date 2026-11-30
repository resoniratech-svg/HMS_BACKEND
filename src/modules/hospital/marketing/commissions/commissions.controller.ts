import { Request, Response, NextFunction } from 'express';
import { commissionsService } from './commissions.service';
import {
  listCommissionsQuerySchema,
  shareStatementSchema,
  queryCommissionSchema,
  createCommissionQuerySchema,
} from './commissions.schema';

export class CommissionsController {
  async listCommissions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const query = listCommissionsQuerySchema.parse(req.query);

      const result = await commissionsService.listCommissions(hospitalId!, query);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async getPartnerCommissions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const partnerId = req.params.partnerId as string;

      const result = await commissionsService.getPartnerCommissions(hospitalId!, partnerId);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async getCommissionById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const id = req.params.id as string;

      const result = await commissionsService.getCommissionById(hospitalId!, id);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async downloadStatementPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const id = req.params.id as string;

      const pdfBuffer = await commissionsService.downloadStatementPdf(hospitalId!, id);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="CommissionStatement-${id}.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      next(err);
    }
  }

  async shareStatement(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const id = req.params.id as string;

      const parsed = shareStatementSchema.parse(req.body);

      const result = await commissionsService.shareStatement(hospitalId!, id, parsed);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async queryCommission(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const actorId = req.marketingUser?.id ?? req.user?.sub;
      const id = req.params.id as string;

      const parsed = queryCommissionSchema.parse(req.body);

      const result = await commissionsService.queryCommission(
        hospitalId!,
        actorId!,
        id,
        parsed.notes ?? parsed.description ?? ''
      );

      res.status(201).json({
        success: true,
        data: result.task,
      });
    } catch (err) {
      next(err);
    }
  }

  async createCommissionQuery(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const actorId = req.marketingUser?.id ?? req.user?.sub;

      const parsed = createCommissionQuerySchema.parse(req.body);

      const result = await commissionsService.createCommissionQuery(
        hospitalId!,
        actorId!,
        parsed
      );

      res.status(200).json({
        success: true,
        data: {
          task: result.task,
          taskId: result.task.id,
          taskNo: result.task.taskNo,
          status: result.task.status,
          message: result.message,
        },
        message: result.message,
      });
    } catch (err) {
      next(err);
    }
  }
}

export const commissionsController = new CommissionsController();
