import { Request, Response, NextFunction } from 'express';
import * as handoverService from './handover.service';
import {
  submitHandoverSchema,
  acknowledgeHandoverSchema,
  listHandoversQuerySchema,
} from './handover.schemas';

export async function getHandoverDraft(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const branchId = (req as any).branchId;
    const modShiftId = (req as any).modShift?.id ?? null;

    const data = await handoverService.compileHandoverDraft(hospitalId, {
      userId,
      modShiftId,
      branchId,
    });
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function submitHandover(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const branchId = (req as any).branchId;
    const modShiftId = (req as any).modShift?.id ?? null;

    const input = submitHandoverSchema.parse(req.body);
    const data = await handoverService.submitHandover(hospitalId, input, {
      userId,
      modShiftId,
      branchId,
    });
    res.json({ success: true, data, message: 'Shift handover submitted successfully' });
  } catch (error) {
    next(error);
  }
}

export async function acknowledgeHandover(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const branchId = (req as any).branchId;
    const modShiftId = (req as any).modShift?.id ?? null;
    const handoverId = req.params.id as string;

    const input = acknowledgeHandoverSchema.parse(req.body);
    const data = await handoverService.acknowledgeHandover(hospitalId, handoverId, input, {
      userId,
      modShiftId,
      branchId,
    });
    res.json({ success: true, data, message: 'Shift handover acknowledged and accepted successfully' });
  } catch (error) {
    next(error);
  }
}

export async function getHandoverDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const id = req.params.id as string;

    const data = await handoverService.getHandoverById(hospitalId, id);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function listHandovers(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const query = listHandoversQuerySchema.parse(req.query);

    const data = await handoverService.listHandovers(hospitalId, query);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function exportHandoverPdf(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const id = req.params.id as string;

    const pdfBuffer = await handoverService.generateHandoverPdf(hospitalId, id);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=mod-handover-${id.slice(-8)}.pdf`);
    res.status(200).send(pdfBuffer);
  } catch (error) {
    next(error);
  }
}
