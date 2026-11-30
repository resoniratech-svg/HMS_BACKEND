import { Request, Response, NextFunction } from 'express';
import * as partiesService from './parties.service';

function param(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? val[0] : (val ?? '');
}

export async function listParties(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = {
      partyType: req.query.partyType as string | undefined,
      search: req.query.search as string | undefined,
      status: req.query.status as string | undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    };
    const result = await partiesService.listParties(hospitalId, query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getParty(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const party = await partiesService.getPartyById(hospitalId, param(req, 'id'));
    res.json({ success: true, data: party });
  } catch (err) {
    next(err);
  }
}

export async function createParty(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const party = await partiesService.createParty(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: party });
  } catch (err) {
    next(err);
  }
}

export async function updateParty(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const party = await partiesService.updateParty(hospitalId, param(req, 'id'), req.body, actorId);
    res.json({ success: true, data: party });
  } catch (err) {
    next(err);
  }
}
