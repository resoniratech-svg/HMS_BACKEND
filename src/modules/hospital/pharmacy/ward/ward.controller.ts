import { Request, Response } from 'express';
import {
  GetWardQueueQuerySchema,
  VerifyOrderSchema,
  QueryOrderSchema,
  SupplyIpdOrdersSchema,
  FulfillWardIndentSchema,
  DispenseDischargeSchema,
  GetDischargeQueueQuerySchema,
} from './ward.schemas';
import * as wardService from './ward.service';

export async function getWardQueue(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const query = GetWardQueueQuerySchema.parse(req.query);
    const storeId = req.query.storeId as string | undefined;

    const data = await wardService.getWardOrdersQueue(hospitalId, query, storeId);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'WARD_QUEUE_ERROR',
      message: err.message,
    });
  }
}

export async function verifyOrder(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).user;
    const orderId = req.params.orderId || req.body.orderId;
    const input = VerifyOrderSchema.parse({
      ...req.body,
      orderId,
    });

    const data = await wardService.verifyOrder(hospitalId, input, user);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'VERIFY_ORDER_ERROR',
      message: err.message,
    });
  }
}

export async function queryOrder(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).user;
    const orderId = req.params.orderId || req.body.orderId;
    const input = QueryOrderSchema.parse({
      ...req.body,
      orderId,
    });

    const data = await wardService.queryOrder(hospitalId, input, user);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'QUERY_ORDER_ERROR',
      message: err.message,
    });
  }
}

export async function supplyOrders(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).user;
    const input = SupplyIpdOrdersSchema.parse(req.body);

    const data = await wardService.supplyIpdOrders(hospitalId, input, user);
    return res.status(201).json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'SUPPLY_ORDERS_ERROR',
      message: err.message,
    });
  }
}

export async function supplyStatOrders(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).user;
    const input = SupplyIpdOrdersSchema.parse({
      ...req.body,
      isStat: true,
    });

    const data = await wardService.supplyIpdOrders(hospitalId, input, user);
    return res.status(201).json({
      success: true,
      data,
      message: 'STAT emergency medication supplied.',
    });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'STAT_SUPPLY_ERROR',
      message: err.message,
    });
  }
}

export async function getWardIndents(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const storeId = req.query.storeId as string;
    if (!storeId) {
      return res.status(400).json({
        success: false,
        code: 'STORE_REQUIRED',
        message: 'storeId query parameter is required to view ward indents.',
      });
    }

    const data = await wardService.getWardIndentsQueue(hospitalId, storeId);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'WARD_INDENTS_ERROR',
      message: err.message,
    });
  }
}

export async function fulfillIndent(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).user;
    const indentId = req.params.indentId || (req.params as any).docId || req.body.indentId;
    const input = FulfillWardIndentSchema.parse({
      ...req.body,
      indentId,
    });

    const data = await wardService.fulfillWardIndent(hospitalId, input, user);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'FULFILL_INDENT_ERROR',
      message: err.message,
    });
  }
}

export async function getDischargeMedicines(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const query = GetDischargeQueueQuerySchema.parse(req.query);

    const data = await wardService.getDischargeMedicinesQueue(hospitalId, query);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'DISCHARGE_QUEUE_ERROR',
      message: err.message,
    });
  }
}

export async function dispenseDischarge(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).user;
    const prescriptionNo = req.params.prescriptionNo || req.body.prescriptionNo;
    const input = DispenseDischargeSchema.parse({
      ...req.body,
      ...(prescriptionNo ? { prescriptionNo } : {}),
    });

    const data = await wardService.dispenseDischargeMedications(hospitalId, input, user);
    return res.status(201).json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'DISCHARGE_DISPENSE_ERROR',
      message: err.message,
    });
  }
}
