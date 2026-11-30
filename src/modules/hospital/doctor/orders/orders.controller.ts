import { Request, Response } from 'express';
import * as ordersService from './orders.service';

export async function postCreateOrder(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const order = await ordersService.placeSingleOrder(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: order });
  } catch (error: any) {
    if (error.message === 'ENCOUNTER_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Encounter not found' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postBulkOrders(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const orders = await ordersService.placeBulkOrders(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: orders });
  } catch (error: any) {
    if (error.message === 'ENCOUNTER_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Encounter not found' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function getEncounterOrders(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const encounterId = req.params.id as string;
    const { orderType, status, resultStatus, isCritical } = req.query;

    const orders = await ordersService.listEncounterOrders(hospitalId, encounterId, {
      orderType: orderType ? String(orderType) : undefined,
      status: status ? String(status) : undefined,
      resultStatus: resultStatus ? String(resultStatus) : undefined,
      isCritical: isCritical !== undefined ? isCritical === 'true' : undefined,
    });
    res.json({ success: true, data: orders });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function getOrderById(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const orderId = req.params.id as string;
    const order = await ordersService.getOrderById(hospitalId, orderId);
    res.json({ success: true, data: order });
  } catch (error: any) {
    if (error.message === 'ORDER_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Order not found' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postCriticalAck(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const orderId = req.params.id as string;
    const updated = await ordersService.acknowledgeCriticalResult(
      hospitalId,
      orderId,
      userId,
      req.body,
    );
    res.json({ success: true, data: updated });
  } catch (error: any) {
    if (error.message === 'ORDER_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Order not found' });
      return;
    }
    if (error.message === 'ORDER_NOT_CRITICAL') {
      res.status(400).json({ success: false, error: 'Order is not marked critical' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postReviewResult(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const orderId = req.params.id as string;
    const updated = await ordersService.reviewResult(hospitalId, orderId, userId, req.body);
    res.json({ success: true, data: updated });
  } catch (error: any) {
    if (error.message === 'ORDER_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Order not found' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postReplyConsult(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user.role || 'doctor';
    const orderId = req.params.id as string;
    const result = await ordersService.replyToConsult(
      hospitalId,
      orderId,
      userId,
      userRole,
      req.body,
    );
    res.json({ success: true, data: result });
  } catch (error: any) {
    if (error.message === 'ORDER_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Order not found' });
      return;
    }
    if (error.message === 'NOT_A_CONSULT_ORDER') {
      res.status(400).json({ success: false, error: 'Order is not a consult request' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function getPendingConsults(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const consults = await ordersService.listPendingConsults(hospitalId, userId);
    res.json({ success: true, data: consults });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postSaveOrderSet(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const orderSet = await ordersService.saveOrderSet(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: orderSet });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function getOrderSets(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const sets = await ordersService.listOrderSets(hospitalId, userId);
    res.json({ success: true, data: sets });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function deleteOrderSet(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const orderSetId = req.params.id as string;
    const result = await ordersService.deleteOrderSet(hospitalId, orderSetId, userId);
    res.json(result);
  } catch (error: any) {
    if (error.message === 'ORDER_SET_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Order set not found' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postApplyOrderSet(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const encounterId = req.params.id as string;
    const orderSetId = req.params.orderSetId as string;
    const placed = await ordersService.applyOrderSet(
      hospitalId,
      encounterId,
      orderSetId,
      userId,
    );
    res.status(201).json({ success: true, data: placed });
  } catch (error: any) {
    if (error.message === 'ORDER_SET_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Order set not found' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}
