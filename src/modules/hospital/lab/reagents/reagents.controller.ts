import { Request, Response, NextFunction } from 'express';
import * as reagentsService from './reagents.service';

export async function getReagentStock(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const stock = await reagentsService.getReagentStock(hospitalId);
    res.json({ success: true, data: stock });
  } catch (error) {
    next(error);
  }
}

export async function postReagentIndent(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    let items = req.body.items;
    const remarks = req.body.remarks || req.body.notes || req.body.priority;

    if (!Array.isArray(items) || items.length === 0) {
      const singleItem = req.body.itemId || req.body.itemCode || req.body.code;
      const singleQty = req.body.quantity !== undefined ? req.body.quantity : req.body.qty;
      if (singleItem && singleQty != null) {
        items = [{ itemId: singleItem, qty: Number(singleQty), remarks }];
      } else {
        res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'items array is required' });
        return;
      }
    } else {
      items = items.map((i: any) => ({
        itemId: i.itemId || i.itemCode || i.code,
        qty: Number(i.qty !== undefined ? i.qty : i.quantity !== undefined ? i.quantity : 1),
        remarks: i.remarks || i.notes,
      }));
    }

    const indent = await reagentsService.createReagentIndent(hospitalId, userId, { items, remarks });
    res.status(201).json({ success: true, data: indent });
  } catch (error) {
    next(error);
  }
}

export async function postReagentReceive(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const { indentDocId, items } = req.body;

    if (!indentDocId || !Array.isArray(items)) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'indentDocId and items are required' });
      return;
    }

    const received = await reagentsService.receiveReagents(hospitalId, userId, { indentDocId, items });
    res.json({ success: true, data: received });
  } catch (error) {
    next(error);
  }
}

export async function postOpenLot(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const itemId = (req.params.itemId || req.params.id) as string;
    const lotNumber = req.body.lotNumber || req.body.lot;
    const stabilityDays = req.body.stabilityDays !== undefined ? req.body.stabilityDays : req.body.stabilityDaysAfterOpening;
    const { openedAt } = req.body;

    if (!lotNumber) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'lotNumber is required' });
      return;
    }

    const opened = await reagentsService.openReagentLot(hospitalId, userId, itemId, {
      lotNumber,
      stabilityDays: stabilityDays != null ? Number(stabilityDays) : undefined,
      openedAt: openedAt ? new Date(openedAt) : undefined,
    });

    res.json({ success: true, data: opened });
  } catch (error) {
    next(error);
  }
}

export async function postConsumeReagents(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const itemId = req.body.itemId || req.body.id || req.body.itemCode;
    const consumedQty = req.body.consumedQty !== undefined ? req.body.consumedQty : req.body.qty !== undefined ? req.body.qty : req.body.quantity;
    const remarks = req.body.remarks || req.body.notes || req.body.reason;
    const { testRunsCount } = req.body;

    if (!itemId || consumedQty == null) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'itemId and consumedQty are required' });
      return;
    }

    const movement = await reagentsService.consumeReagents(hospitalId, userId, {
      itemId,
      consumedQty: Number(consumedQty),
      testRunsCount: testRunsCount != null ? Number(testRunsCount) : undefined,
      remarks,
    });

    res.status(201).json({ success: true, data: movement });
  } catch (error) {
    next(error);
  }
}
