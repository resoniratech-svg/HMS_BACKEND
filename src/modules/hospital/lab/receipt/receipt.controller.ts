import { Request, Response, NextFunction } from 'express';
import * as receiptService from './receipt.service';

export async function postScanBarcode(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const { barcode } = req.body;

    if (!barcode) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Barcode is required' });
      return;
    }

    const details = await receiptService.scanBarcodeDetails(hospitalId, barcode);
    res.json({ success: true, data: details });
  } catch (error) {
    next(error);
  }
}

export async function postAcceptSpecimen(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const barcode = (req.params.barcode || req.params.id) as string;

    const accepted = await receiptService.acceptSpecimen(hospitalId, userId, barcode, req.body);
    res.json({ success: true, data: accepted });
  } catch (error) {
    next(error);
  }
}

export async function postRejectSpecimen(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const barcode = (req.params.barcode || req.params.id) as string;
    const { reason } = req.body;
    const note = req.body.note || req.body.notes;

    if (!reason) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Rejection reason is required' });
      return;
    }

    const result = await receiptService.rejectSpecimen(hospitalId, userId, barcode, { reason, note });
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function postBatchAccept(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const { barcodes } = req.body;

    if (!Array.isArray(barcodes) || barcodes.length === 0) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'barcodes array is required' });
      return;
    }

    const results = await receiptService.batchAcceptSpecimens(hospitalId, userId, barcodes);
    res.json({ success: true, data: results });
  } catch (error) {
    next(error);
  }
}

export async function patchSpecimenStorage(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const barcode = (req.params.barcode || req.params.id) as string;

    const updated = await receiptService.updateSpecimenStorage(hospitalId, userId, barcode, req.body);
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}
