import { Request, Response, NextFunction } from 'express';
import { BankService } from './bank.service';
import {
  StatementUploadSchema,
  AutoMatchSchema,
  ManualMatchSchema,
  ListBankItemsSchema,
  ReconciliationSummarySchema,
} from './bank.schemas';

export class BankController {
  static async getBankAccounts(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const accounts = await BankService.getBankAccounts(hospitalId);
      res.json({ success: true, data: accounts });
    } catch (err) {
      next(err);
    }
  }

  static async importStatement(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const actorId = req.user?.sub;
      const input = StatementUploadSchema.parse(req.body);

      const result = await BankService.importStatement(hospitalId, input, actorId);
      res.status(201).json({
        success: true,
        message: `Successfully imported ${result.importedCount} statement lines`,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  static async autoMatch(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const input = AutoMatchSchema.parse(req.body || {});

      const result = await BankService.autoMatch(hospitalId, input);
      res.json({
        success: true,
        message: `Auto-reconciliation matched ${result.matchedCount} transactions`,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  static async manualMatch(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const statementItemId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const input = ManualMatchSchema.parse(req.body);

      const result = await BankService.manualMatch(hospitalId, statementItemId, input);
      res.json({
        success: true,
        message: 'Statement line matched successfully',
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  static async unmatch(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const statementItemId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

      const result = await BankService.unmatch(hospitalId, statementItemId);
      res.json({
        success: true,
        message: 'Statement line unmatched successfully',
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  static async listBankItems(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const query = ListBankItemsSchema.parse(req.query);

      const result = await BankService.listBankItems(hospitalId, query);
      res.json({
        success: true,
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }

  static async getReconciliationSummary(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const query = ReconciliationSummarySchema.parse(req.query);

      const result = await BankService.getReconciliationSummary(hospitalId, query);
      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
}
