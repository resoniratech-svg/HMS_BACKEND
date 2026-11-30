import { Request, Response, NextFunction } from 'express';
import * as wardBoardService from './wardBoard.service';

export async function getWardBoardHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const wardId = req.query.ward as string | undefined;

    const viewerId = req.hospitalUser?.sub ?? req.user?.sub;
    const data = await wardBoardService.getWardBoardData(hospitalId, wardId, viewerId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
