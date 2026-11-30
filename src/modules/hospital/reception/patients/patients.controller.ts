import { Request, Response, NextFunction } from 'express';
import * as patientsService from './patients.service';
import { getPatientByIdCore, updatePatientCore } from '../../core/patients.core';
import { SearchPatientsQuerySchema, SearchReferralSourcesSchema } from './patients.schemas';

export async function searchPatients(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const parsed = SearchPatientsQuerySchema.parse(req.query);
    const result = await patientsService.searchPatients(hospitalId, parsed);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function checkDuplicate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await patientsService.checkDuplicatePatient(hospitalId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const result = await patientsService.registerPatient(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function registerUnknown(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const result = await patientsService.registerUnknownPatient(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function registerNewborn(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const result = await patientsService.registerNewborn(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getPatient(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const patient = await getPatientByIdCore(hospitalId, id);
    res.json({ success: true, data: patient });
  } catch (err) {
    next(err);
  }
}

export async function updatePatient(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const updated = await updatePatientCore(hospitalId, id, req.body, actorId);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function getSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const summary = await patientsService.getPatientSummary(hospitalId, id);
    res.json({ success: true, data: summary });
  } catch (err) {
    next(err);
  }
}

export async function getCard(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const cardData = await patientsService.getPatientCardPrintData(hospitalId, id);
    res.json({ success: true, data: cardData });
  } catch (err) {
    next(err);
  }
}

export async function addDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const result = await patientsService.addPatientDocument(hospitalId, id, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function merge(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const result = await patientsService.mergePatients(hospitalId, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function searchReferralSources(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const parsed = SearchReferralSourcesSchema.parse(req.query);
    const result = await patientsService.searchReferralSources(hospitalId, parsed.type, parsed.q);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
