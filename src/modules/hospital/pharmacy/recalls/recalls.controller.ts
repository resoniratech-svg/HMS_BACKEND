import { Request, Response } from 'express';
import { InitiateRecallSchema, CloseRecallSchema } from './recalls.schemas';
import * as recallService from './recalls.service';

export async function initiateRecall(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).user;
    const input = InitiateRecallSchema.parse(req.body);

    const data = await recallService.initiateDrugRecall(hospitalId, input, user);
    return res.status(201).json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'INITIATE_RECALL_ERROR',
      message: err.message,
    });
  }
}

export async function listRecalls(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const status = req.query.status as string | undefined;

    const data = await recallService.listDrugRecalls(hospitalId, status);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'LIST_RECALLS_ERROR',
      message: err.message,
    });
  }
}

export async function getRecallDetails(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const recallId = req.params.recallId as string;

    const data = await recallService.getDrugRecallDetails(hospitalId, recallId);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'GET_RECALL_ERROR',
      message: err.message,
    });
  }
}

export async function closeRecall(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).user;
    const recallId = req.params.recallId as string;
    const input = CloseRecallSchema.parse(req.body);

    const data = await recallService.closeDrugRecall(hospitalId, recallId, input, user);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'CLOSE_RECALL_ERROR',
      message: err.message,
    });
  }
}

export async function printRecallDossier(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const recallId = req.params.recallId as string;

    const pdfBuffer = await recallService.generateRecallDossierPdf(hospitalId, recallId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="recall_dossier_${recallId}.pdf"`);
    return res.send(pdfBuffer);
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'RECALL_DOSSIER_PRINT_ERROR',
      message: err.message,
    });
  }
}
