import { Request, Response, NextFunction } from 'express';
import { checkResultsGating } from './resultsGating.service';

export async function getResultsGating(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const encounterId = Array.isArray(req.params.encounterId) ? req.params.encounterId[0] : req.params.encounterId;

    const result = await checkResultsGating(hospitalId, encounterId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
