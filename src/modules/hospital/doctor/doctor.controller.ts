import { Request, Response, NextFunction } from 'express';
import { getDoctorUpdates } from './dashboard/updates.service';
import { requestBreakGlassAccess } from './workspace/breakGlass.service';
import { recordLastViewed } from './workspace/lastViewed.service';
import { getCurrentDoctorDuty } from '../clinical/duty-roster/dutyRoster.service';
import { getDutyShiftSnapshot } from './duty/dutySnapshot.service';
import * as delegationService from './schedule/delegations.service';

export async function getUpdates(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const sinceStr = req.query.since as string;
    const sinceDate = sinceStr ? new Date(sinceStr) : new Date(Date.now() - 24 * 60 * 60 * 1000);

    const updates = await getDoctorUpdates(hospitalId, userId, sinceDate);
    res.json({ success: true, data: updates });
  } catch (err) {
    next(err);
  }
}

export async function postBreakGlass(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const patientId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const { reason } = req.body;

    const grant = await requestBreakGlassAccess(hospitalId, userId, patientId, reason);
    res.status(201).json({
      success: true,
      message: 'Emergency break-glass access granted for 4 hours',
      data: grant,
    });
  } catch (err) {
    next(err);
  }
}

export async function postViewed(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const encounterId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const result = await recordLastViewed(hospitalId, userId, encounterId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getCurrentDuty(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;

    const current = await getCurrentDoctorDuty(hospitalId, userId);
    res.json({ success: true, data: current });
  } catch (err) {
    next(err);
  }
}

export async function getDutySnapshot(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;

    const snapshot = await getDutyShiftSnapshot(hospitalId, userId);
    res.json({ success: true, data: snapshot });
  } catch (err) {
    next(err);
  }
}

export async function createDelegation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;

    const grant = await delegationService.createDelegation(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: grant });
  } catch (err) {
    next(err);
  }
}

export async function endDelegation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const grantId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const updated = await delegationService.endDelegation(hospitalId, userId, grantId);
    res.json({ success: true, message: 'Delegation ended successfully', data: updated });
  } catch (err) {
    next(err);
  }
}

export async function listDelegations(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;

    const delegations = await delegationService.listUserDelegations(hospitalId, userId);
    res.json({ success: true, data: delegations });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 2 CONTROLLERS
// ─────────────────────────────────────────────────────────────────────────────

import * as workspaceService from './workspace/workspace.service';
import * as allergiesService from './allergies/allergies.service';
import * as diagnosesService from './diagnoses/diagnoses.service';
import * as careTeamService from './workspace/careTeam.service';
import * as billingService from './workspace/billingSummary.service';

export async function getPatientHeader(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const patientId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const encounterId = req.query.encounterId as string | undefined;

    const data = await workspaceService.getPatientHeader(hospitalId, patientId, encounterId);
    res.json({ success: true, data });
  } catch (err: any) {
    if (err.message === 'PATIENT_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Patient not found' });
      return;
    }
    next(err);
  }
}

export async function getPatientSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const patientId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const encounterId = req.query.encounterId as string | undefined;

    const data = await workspaceService.getPatientSummary(hospitalId, patientId, encounterId, userId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getEncounterTimeline(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const encounterId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const { types, since, limit } = req.query;

    const typeArr = typeof types === 'string' ? types.split(',').map((t) => t.trim()) : undefined;
    const sinceDate = typeof since === 'string' ? new Date(since) : undefined;
    const limitNum = typeof limit === 'string' ? parseInt(limit, 10) : undefined;

    const data = await workspaceService.getEncounterTimeline(hospitalId, encounterId, userId, {
      types: typeArr,
      since: sinceDate,
      limit: limitNum,
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getEncounterVitals(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const encounterId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const { from, to } = req.query;

    const fromDate = typeof from === 'string' ? new Date(from) : undefined;
    const toDate = typeof to === 'string' ? new Date(to) : undefined;

    const data = await workspaceService.getEncounterVitals(hospitalId, encounterId, fromDate, toDate);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getIntakeOutput(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const encounterId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const date = req.query.date as string | undefined;

    const data = await workspaceService.getIntakeOutput(hospitalId, encounterId, date ? new Date(date) : undefined);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getDocuments(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const encounterId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const data = await workspaceService.getEncounterDocuments(hospitalId, encounterId);
    res.json({ success: true, data });
  } catch (err: any) {
    if (err.message === 'ENCOUNTER_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Encounter not found' });
      return;
    }
    next(err);
  }
}

export async function postDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const encounterId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const data = await workspaceService.addEncounterDocument(hospitalId, encounterId, userId, req.body);
    res.status(201).json({ success: true, data });
  } catch (err: any) {
    if (err.message === 'ENCOUNTER_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Encounter not found' });
      return;
    }
    next(err);
  }
}

export async function getPatientAllergies(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const patientId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const status = req.query.status as string | undefined;

    const allergies = await allergiesService.listPatientAllergies(hospitalId, patientId, status);
    res.json({ success: true, data: allergies });
  } catch (err) {
    next(err);
  }
}

export async function postPatientAllergy(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const patientId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const allergy = await allergiesService.createAllergy(hospitalId, patientId, userId, req.body);
    res.status(201).json({ success: true, data: allergy });
  } catch (err) {
    next(err);
  }
}

export async function patchAllergy(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const allergyId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const updated = await allergiesService.updateAllergy(hospitalId, allergyId, userId, req.body);
    res.json({ success: true, data: updated });
  } catch (err: any) {
    if (err.message === 'ALLERGY_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Allergy record not found' });
      return;
    }
    next(err);
  }
}

export async function getDiagnoses(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const { patientId, encounterId, status } = req.query;

    const targetPatientId = typeof patientId === 'string' ? patientId : undefined;
    const targetEncounterId =
      typeof encounterId === 'string'
        ? encounterId
        : req.baseUrl.includes('encounters') || req.path.includes('/encounters/')
        ? (Array.isArray(req.params.id) ? req.params.id[0] : req.params.id)
        : undefined;

    const diagnoses = await diagnosesService.listDiagnoses(hospitalId, {
      patientId: targetPatientId,
      encounterId: targetEncounterId,
      status: typeof status === 'string' ? status : undefined,
    });
    res.json({ success: true, data: diagnoses });
  } catch (err) {
    next(err);
  }
}

export async function postDiagnosis(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const encounterId =
      req.path.includes('/encounters/') || req.baseUrl.includes('encounters')
        ? (Array.isArray(req.params.id) ? req.params.id[0] : req.params.id)
        : req.body.encounterId;

    const input = {
      ...req.body,
      encounterId: encounterId || req.body.encounterId,
    };

    const diagnosis = await diagnosesService.createDiagnosis(hospitalId, userId, input);
    res.status(201).json({ success: true, data: diagnosis });
  } catch (err: any) {
    if (err.message === 'PATIENT_ID_REQUIRED') {
      res.status(400).json({ success: false, code: 'PATIENT_ID_REQUIRED', message: 'Patient ID is required' });
      return;
    }
    next(err);
  }
}

export async function patchDiagnosis(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const diagnosisId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const updated = await diagnosesService.updateDiagnosis(hospitalId, diagnosisId, userId, req.body);
    res.json({ success: true, data: updated });
  } catch (err: any) {
    if (err.message === 'DIAGNOSIS_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Diagnosis not found' });
      return;
    }
    next(err);
  }
}

export async function getCareTeam(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const encounterId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const data = await careTeamService.getCareTeam(hospitalId, encounterId);
    res.json({ success: true, data });
  } catch (err: any) {
    if (err.message === 'ENCOUNTER_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Encounter not found' });
      return;
    }
    next(err);
  }
}

export async function postCareTeamMember(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const encounterId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const updated = await careTeamService.addCareTeamMember(hospitalId, encounterId, userId, req.body);
    res.status(201).json({ success: true, data: updated });
  } catch (err: any) {
    if (err.message === 'ENCOUNTER_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Encounter not found' });
      return;
    }
    next(err);
  }
}

export async function deleteCareTeamMember(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const encounterId = Array.isArray(req.params.encounterId) ? req.params.encounterId[0] : req.params.encounterId;
    const memberUserId = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;

    const updated = await careTeamService.removeCareTeamMember(hospitalId, encounterId, userId, memberUserId);
    res.json({ success: true, message: 'Care team member removed', data: updated });
  } catch (err: any) {
    if (err.message === 'ENCOUNTER_NOT_FOUND' || err.message === 'CARE_TEAM_MEMBER_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: err.message });
      return;
    }
    next(err);
  }
}

export async function getBillingSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const encounterId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const data = await billingService.getBillingSummary(hospitalId, encounterId);
    res.json({ success: true, data });
  } catch (err: any) {
    if (err.message === 'ENCOUNTER_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Encounter not found' });
      return;
    }
    next(err);
  }
}

export async function postDiscount(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const userRole = (req.hospitalUser as any)?.roleCode || (req.user as any)?.role || 'doctor';
    const encounterId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const result = await billingService.requestOrApplyDiscount(hospitalId, encounterId, userId, userRole, req.body);
    res.json({ success: true, data: result });
  } catch (err: any) {
    if (err.message === 'ENCOUNTER_NOT_FOUND' || err.message === 'CHARGE_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: err.message });
      return;
    }
    if (err.message === 'INVALID_DISCOUNT_AMOUNT') {
      res.status(400).json({ success: false, code: 'INVALID_AMOUNT', message: 'Invalid discount amount or percentage' });
      return;
    }
    next(err);
  }
}

