import { Request, Response, NextFunction } from 'express';
import { ReportsService } from './reports.service';
import {
  CollectionsReportQuerySchema,
  DailyRegisterQuerySchema,
  RevenueByDeptQuerySchema,
  PayerSettlementReportQuerySchema,
} from './reports.schemas';

export class ReportsController {
  static async getCollectionsReport(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const query = CollectionsReportQuerySchema.parse(req.query);

      const result = await ReportsService.getCollectionsReport(hospitalId, query);
      if (result.format === 'csv' && 'content' in result) {
        res.setHeader('Content-Type', result.contentType || 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="collections_report_${new Date().toISOString().slice(0, 10)}.csv"`);
        return res.send(result.content);
      }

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

  static async getDailyCollectionRegister(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const query = DailyRegisterQuerySchema.parse(req.query);

      const result = await ReportsService.getDailyCollectionRegister(hospitalId, query);
      if (result.format === 'csv' && 'content' in result) {
        res.setHeader('Content-Type', result.contentType || 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="daily_collection_register_${new Date().toISOString().slice(0, 10)}.csv"`);
        return res.send(result.content);
      }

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

  static async getRevenueByDepartment(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const query = RevenueByDeptQuerySchema.parse(req.query);

      const result = await ReportsService.getRevenueByDepartment(hospitalId, query);
      if (result.format === 'csv' && 'content' in result) {
        res.setHeader('Content-Type', result.contentType || 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="revenue_by_department_${new Date().toISOString().slice(0, 10)}.csv"`);
        return res.send(result.content);
      }

      res.json({
        success: true,
        totalRevenue: result.totalRevenue,
        totalBills: result.totalBills,
        departments: result.departments,
      });
    } catch (err) {
      next(err);
    }
  }

  static async getPayerSettlementReport(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const query = PayerSettlementReportQuerySchema.parse(req.query);

      const result = await ReportsService.getPayerSettlementReport(hospitalId, query);
      if (result.format === 'csv' && 'content' in result) {
        res.setHeader('Content-Type', result.contentType || 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="payer_settlements_${new Date().toISOString().slice(0, 10)}.csv"`);
        return res.send(result.content);
      }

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
}
