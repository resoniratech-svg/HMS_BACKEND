import { Request, Response, NextFunction } from 'express';
import {
  admitPatientSchema,
  reserveBedSchema,
  cancelReservationSchema,
  receiveBedSchema,
  transferBedSchema,
  bedActionSchema,
  releaseBedSchema,
  bedBoardQuerySchema,
} from './admissions.schemas';
import * as admissionsService from './admissions.service';

export async function getLiveBedBoardController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const filter = bedBoardQuerySchema.parse(req.query);
    const result = await admissionsService.getLiveBedBoard(req.hospitalId!, filter);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function admitPatientController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = admitPatientSchema.parse(req.body);
    const result = await admissionsService.admitPatient(req.hospitalId!, parsed, {
      sub: req.hospitalUser?.sub ?? 'system',
      role: req.hospitalUser?.role ?? 'receptionist',
      branchId: req.branchId,
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function reserveBedController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = reserveBedSchema.parse(req.body);
    const result = await admissionsService.reserveBed(
      req.hospitalId!,
      parsed,
      req.hospitalUser?.sub ?? 'system',
    );
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function cancelBedReservationController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = cancelReservationSchema.parse(req.body);
    const result = await admissionsService.cancelBedReservation(
      req.hospitalId!,
      parsed.encounterId,
      req.hospitalUser?.sub ?? 'system',
    );
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function receiveBedController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = receiveBedSchema.parse(req.body);
    const result = await admissionsService.receiveBed(
      req.hospitalId!,
      parsed.bedId,
      req.hospitalUser?.sub ?? 'system',
    );
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function transferBedController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = transferBedSchema.parse(req.body);
    const result = await admissionsService.transferBed(
      req.hospitalId!,
      parsed,
      req.hospitalUser?.sub ?? 'system',
    );
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getDischargeChecklistController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const encounterId = String(req.params.encounterId);
    const result = await admissionsService.getDischargeChecklist(req.hospitalId!, encounterId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function releaseBedAndDischargeController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = releaseBedSchema.parse(req.body);
    const result = await admissionsService.releaseBedAndDischarge(req.hospitalId!, parsed, {
      sub: req.hospitalUser?.sub ?? 'system',
      role: req.hospitalUser?.role ?? 'receptionist',
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function bedActionController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const bedId = String(req.params.bedId);
    const parsed = bedActionSchema.parse(req.body);
    const actorId = req.hospitalUser?.sub ?? 'system';

    let result;
    if (parsed.action === 'mark_cleaned') {
      result = await admissionsService.markBedCleaningDone(req.hospitalId!, bedId, actorId);
    } else if (parsed.action === 'block') {
      result = await admissionsService.blockBed(req.hospitalId!, bedId, parsed.reason ?? 'Maintenance', actorId);
    } else {
      result = await admissionsService.unblockBed(req.hospitalId!, bedId, actorId);
    }

    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getAdmissionPrintDataController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const encounterId = String(req.params.encounterId);
    const format = String(req.query.format || '').toLowerCase();
    const accepts = req.headers.accept || '';

    if (format === 'pdf' || req.path.endsWith('/pdf') || (!format && accepts === 'application/pdf')) {
      const pdf = await admissionsService.generateAdmissionFormPdf(req.hospitalId!, encounterId);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="admission-form-${encounterId}.pdf"`);
      res.send(pdf);
      return;
    }

    if (format === 'html' || req.path.endsWith('/html') || (!format && accepts.includes('text/html'))) {
      const html = await admissionsService.generateAdmissionFormHtml(req.hospitalId!, encounterId);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(html);
      return;
    }

    const data = await admissionsService.getAdmissionPrintData(req.hospitalId!, encounterId);
    res.json({
      success: true,
      data,
      printableUrls: {
        pdf: `/api/v1/hospital/reception/admissions/${encounterId}/admission-form/pdf`,
        html: `/api/v1/hospital/reception/admissions/${encounterId}/admission-form/html`,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getAdmissionPdfController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const encounterId = String(req.params.encounterId);
    const pdf = await admissionsService.generateAdmissionFormPdf(req.hospitalId!, encounterId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="admission-form-${encounterId}.pdf"`);
    res.send(pdf);
  } catch (err) {
    next(err);
  }
}

export async function getAdmissionHtmlController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const encounterId = String(req.params.encounterId);
    const html = await admissionsService.generateAdmissionFormHtml(req.hospitalId!, encounterId);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    next(err);
  }
}

export async function getDischargePrintDataController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const encounterId = String(req.params.encounterId);
    const format = String(req.query.format || '').toLowerCase();
    const accepts = req.headers.accept || '';

    if (format === 'pdf' || req.path.endsWith('/pdf') || (!format && accepts === 'application/pdf')) {
      const pdf = await admissionsService.generateDischargeGatePassPdf(req.hospitalId!, encounterId);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="gate-pass-${encounterId}.pdf"`);
      res.send(pdf);
      return;
    }

    const data = await admissionsService.getDischargePrintData(req.hospitalId!, encounterId);
    res.json({
      success: true,
      data,
      printableUrls: {
        pdf: `/api/v1/hospital/reception/admissions/discharges/${encounterId}/gate-pass/pdf`,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getDischargePdfController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const encounterId = String(req.params.encounterId);
    const pdf = await admissionsService.generateDischargeGatePassPdf(req.hospitalId!, encounterId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="gate-pass-${encounterId}.pdf"`);
    res.send(pdf);
  } catch (err) {
    next(err);
  }
}
