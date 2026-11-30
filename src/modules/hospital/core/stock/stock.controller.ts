import { Request, Response, NextFunction } from 'express';
import * as stockService from './stock.service';

/**
 * GET /api/v1/hospital/core/stock/live?drugCode=&composition=
 * Live stock for doctors: returns availability level (in_stock / low_stock / out_of_stock)
 * and alternatives with same composition and strength.
 * Batch numbers and rates are never returned.
 */
export async function getLiveStockForDoctors(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const { drugCode, composition } = req.query;
    if (!drugCode && !composition) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Either drugCode or composition parameter is required',
      });
      return;
    }

    const result = await stockService.getLiveStockForDoctorsCore(hospitalId, {
      drugCode: typeof drugCode === 'string' ? drugCode : undefined,
      composition: typeof composition === 'string' ? composition : undefined,
    });

    res.json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}
