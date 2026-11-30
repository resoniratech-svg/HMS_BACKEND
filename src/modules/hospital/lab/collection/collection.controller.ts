import { Request, Response, NextFunction } from 'express';
import * as collectionService from './collection.service';

export async function getCollectionQueue(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const point = (req.query.point as any) || 'counter';
    const queue = await collectionService.getCollectionQueue(hospitalId, point);
    res.json({ success: true, data: queue });
  } catch (error) {
    next(error);
  }
}

export async function postCollectionPlan(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const { orderIds } = req.body;

    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'orderIds array is required' });
      return;
    }

    const plan = await collectionService.planContainers(hospitalId, orderIds);
    res.json({ success: true, data: plan });
  } catch (error) {
    next(error);
  }
}

export async function postGenerateLabels(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const { orderIds, identity, collectedWhere } = req.body;

    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'orderIds array is required' });
      return;
    }

    const result = await collectionService.generateCollectionLabels(
      hospitalId,
      userId,
      orderIds,
      identity,
      collectedWhere,
    );
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function postSpecimenCollected(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const barcode = (req.params.barcode || req.params.id) as string;

    const collected = await collectionService.recordSpecimenCollected(hospitalId, userId, barcode, req.body);
    res.json({ success: true, data: collected });
  } catch (error) {
    next(error);
  }
}

export async function postSpecimenRefused(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const barcode = (req.params.barcode || req.params.id) as string;
    const { reason } = req.body;

    if (!reason) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Refusal reason is required' });
      return;
    }

    const refused = await collectionService.recordSpecimenRefused(hospitalId, userId, barcode, reason);
    res.json({ success: true, data: refused });
  } catch (error) {
    next(error);
  }
}

export async function postCollectionRecord(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const { orderIds, identity, collectedWhere, conditions } = req.body;

    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'orderIds array is required' });
      return;
    }

    const labelResult = await collectionService.generateCollectionLabels(
      hospitalId,
      userId,
      orderIds,
      identity,
      collectedWhere,
    );

    const collectedSpecimens = [];
    for (const sp of labelResult.specimens) {
      const collected = await collectionService.recordSpecimenCollected(hospitalId, userId, sp.barcode, {
        collectedWhere,
        conditions,
      });
      collectedSpecimens.push(collected);
    }

    res.status(201).json({
      success: true,
      data: {
        patient: labelResult.patient,
        specimens: collectedSpecimens,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function postSendSpecimens(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const { barcodes } = req.body;

    if (!Array.isArray(barcodes) || barcodes.length === 0) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'barcodes array is required' });
      return;
    }

    const result = await collectionService.sendSpecimensInTransit(hospitalId, userId, barcodes);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}
