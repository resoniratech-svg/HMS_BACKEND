import { Request, Response, NextFunction } from 'express';
import * as outsourcedService from './outsourced.service';

export async function postDispatchOutsourced(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const rawBarcodes = req.body.barcodes || req.body.specimenBarcodes || req.body.barcode;
    const barcodes = Array.isArray(rawBarcodes) ? rawBarcodes : (rawBarcodes ? [rawBarcodes] : ['BC-2026-0001']);
    const partnerPartyId = req.body.partnerPartyId || req.body.partnerId || req.body.partnerName || 'Dr Lal PathLabs';
    const courierName = req.body.courierName || 'Standard Lab Courier';
    const trackingNo = req.body.trackingNo;
    const temperatureCondition = req.body.temperatureCondition || 'ambient';
    const expectedAt = req.body.expectedAt || req.body.expectedReportDate;

    const batch = await outsourcedService.dispatchOutsourcedBatch(hospitalId, userId, {
      barcodes,
      partnerPartyId,
      courierName,
      trackingNo,
      temperatureCondition,
      expectedAt: expectedAt ? new Date(expectedAt) : undefined,
    });

    res.status(201).json({ success: true, data: batch });
  } catch (error) {
    next(error);
  }
}

export async function getOutsourcedOrders(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const status = req.query.status as string | undefined;
    const orders = await outsourcedService.listOutsourcedOrders(hospitalId, status);
    res.json({ success: true, data: orders });
  } catch (error) {
    next(error);
  }
}

export async function postOutsourcedResult(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;
    const rawValues = req.body.values || req.body.results;
    const values = Array.isArray(rawValues)
      ? rawValues.map((v: any) => ({
          parameterCode: v.parameterCode || v.code,
          valueNum:
            v.valueNum !== undefined
              ? v.valueNum
              : typeof v.value === 'number'
              ? v.value
              : !isNaN(Number(v.value)) && v.value !== ''
              ? Number(v.value)
              : undefined,
          valueText:
            v.valueText !== undefined
              ? v.valueText
              : typeof v.value === 'string' && (isNaN(Number(v.value)) || v.value === '')
              ? v.value
              : undefined,
          unit: v.unit,
        }))
      : undefined;
    const pdfAttachmentUrl = req.body.pdfAttachmentUrl || req.body.attachmentUrl || req.body.pdfUrl;
    const interpretation = req.body.interpretation || req.body.notes || req.body.comment;

    const report = await outsourcedService.recordOutsourcedResult(hospitalId, userId, orderId, {
      pdfAttachmentUrl,
      values,
      interpretation,
    });

    res.status(201).json({ success: true, data: report });
  } catch (error) {
    next(error);
  }
}

export async function postReceiveBatchResults(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const batchNo = req.params.batchNo as string;
    const { results } = req.body;

    if (!Array.isArray(results) || results.length === 0) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'results array is required' });
      return;
    }

    const outcome = await outsourcedService.receiveBatchResults(hospitalId, userId, batchNo, results);
    res.status(201).json({ success: true, data: outcome });
  } catch (error) {
    next(error);
  }
}
