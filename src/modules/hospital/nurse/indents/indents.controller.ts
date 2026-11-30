import { Request, Response, NextFunction } from 'express';
import * as indentsService from './indents.service';

export async function createIndentHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const user = (req as any).user!;
    const result = await indentsService.createIndent(user.hospitalId, user.sub, req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getIndentsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const user = (req as any).user!;
    const status = req.query.status as string | undefined;
    const result = await indentsService.getIndents(user.hospitalId, status, {
      wardLocationId: req.query.ward as string | undefined,
      userId: user.sub,
      mine: req.query.mine === 'true',
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function approveIndentHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const user = (req as any).user!;
    const result = await indentsService.approveIndent(user.hospitalId, user.sub, req.params.indentId as string);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function receiveIndentHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const user = (req as any).user!;
    const result = await indentsService.receiveIndent(user.hospitalId, user.sub, req.params.indentId as string);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function returnMedicinesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const user = (req as any).user!;
    const result = await indentsService.returnMedicines(user.hospitalId, user.sub, req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function useConsumableHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const user = (req as any).user!;
    const result = await indentsService.useConsumable(user.hospitalId, user.sub, req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}
