import { Request, Response, NextFunction } from 'express';
import { validateCouponSchema } from './coupons.schemas';
import { validateCoupon } from './coupons.service';

export async function validateCouponController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = validateCouponSchema.parse(req.body);
    const result = await validateCoupon(req.hospitalId!, parsed);
    res.json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}
