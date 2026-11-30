import { Request, Response, NextFunction } from 'express';
import * as resultsService from './results.service';

export async function getOrderEntry(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const orderId = req.params.id as string;
    const template = await resultsService.getResultEntryTemplate(hospitalId, orderId);
    res.json({ success: true, data: template });
  } catch (error) {
    next(error);
  }
}

export async function postOrderResults(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;
    const rawValues = req.body.values || req.body.results;

    if (!Array.isArray(rawValues)) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'values or results array is required' });
      return;
    }

    const normalizedValues = rawValues.map((item: any) => {
      let valNum: number | null | undefined = item.valueNum;
      let valText: string | null | undefined = item.valueText;

      if (valNum === undefined && valText === undefined && item.value !== undefined) {
        if (typeof item.value === 'number') {
          valNum = item.value;
        } else if (!isNaN(Number(item.value)) && String(item.value).trim() !== '') {
          valNum = Number(item.value);
        } else {
          valText = String(item.value);
        }
      }

      return {
        parameterCode: item.parameterCode || item.code,
        valueNum: valNum,
        valueText: valText,
        comment: item.comment || item.comments,
        deltaComment: item.deltaComment,
        method: item.method,
        analyserCode: item.analyserCode || item.analyser,
        source: item.source,
      };
    });

    const saved = await resultsService.saveOrderResults(hospitalId, userId, orderId, normalizedValues);
    res.status(201).json({ success: true, data: saved });
  } catch (error) {
    next(error);
  }
}

export async function postResultRerun(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const resultId = req.params.id as string;
    const { valueNum, valueText } = req.body;
    const reason = req.body.reason || req.body.rerunReason;

    if (!reason) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Rerun reason is required' });
      return;
    }

    const rerun = await resultsService.recordResultRerun(hospitalId, userId, resultId, {
      valueNum,
      valueText,
      reason,
    });
    res.json({ success: true, data: rerun });
  } catch (error) {
    next(error);
  }
}

export async function postVerifyOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;

    const verified = await resultsService.verifyOrderResults(hospitalId, userId, orderId);
    res.json({ success: true, data: verified });
  } catch (error) {
    next(error);
  }
}

export async function postResultAttachment(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;
    const name = req.body.name || req.body.fileName;
    const url = req.body.url || req.body.fileUrl;
    const mimeType = req.body.mimeType;

    if (!name || !url) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Attachment name and url required' });
      return;
    }

    const updated = await resultsService.attachResultDocument(hospitalId, userId, orderId, {
      name,
      url,
      mimeType: mimeType || 'application/pdf',
    });
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}
