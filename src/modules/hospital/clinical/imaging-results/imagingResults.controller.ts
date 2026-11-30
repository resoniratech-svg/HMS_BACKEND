import { Request, Response, NextFunction } from 'express';
import { ImagingResultsService } from './imagingResults.service';

export class ImagingResultsController {
  static async getEncounterResults(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).user?.id;
      const encounterId = String(req.params.encounterId);

      const results = await ImagingResultsService.getEncounterImagingResults(hospitalId, encounterId, userId);
      res.json({ success: true, data: results });
    } catch (err) {
      next(err);
    }
  }

  static async getStudyResult(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).user?.id;
      const studyId = String(req.params.studyId);

      const result = await ImagingResultsService.getStudyImagingResult(hospitalId, studyId, userId);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  static async getPatientHistory(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const patientId = String(req.params.patientId);

      const history = await ImagingResultsService.getPatientImagingHistory(hospitalId, patientId);
      res.json({ success: true, data: history });
    } catch (err) {
      next(err);
    }
  }
}
