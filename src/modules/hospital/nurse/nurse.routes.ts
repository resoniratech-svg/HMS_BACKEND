import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { branchScope } from '../common/branchScope';
import { validate as validateBody, validateQuery } from '../../../middleware/validate';
import { nurseAccess } from './common/nurseAccess';
import { nurseAuthorize } from './common/nurseAuthorize';
import { requireNurseCredential } from './common/requireNurseCredential';

// Nurse schemas are written as z.object({ body }) or z.object({ query }); the shared middleware validates the
// request part directly, so pass it the matching inner schema (otherwise every request fails with 400)
function validate(schema: any) {
  const shape = schema?.shape;
  if (shape?.query && !shape.body) return validateQuery(shape.query);
  return validateBody(shape?.body ?? schema);
}

import { NurseAuthConfirmSchema } from './auth/authConfirm.schemas';
import * as authConfirmCtrl from './auth/authConfirm.controller';
import * as breakGlassCtrl from './patients/breakGlass.controller';

import {
  CreateAssignmentSchema,
  UpdateAssignmentSchema,
  BreakCoverSchema,
  MarkAbsentSchema,
} from './staffing/staffing.schemas';
import * as staffingCtrl from './staffing/staffing.controller';

import * as wardBoardCtrl from './ward-board/wardBoard.controller';
import * as patientsCtrl from './patients/patients.controller';

import {
  ReceiveBedSchema,
  TransferHandoverSchema,
  AcceptTransferSchema,
} from './admissions/admissions.schemas';
import * as admissionsCtrl from './admissions/admissions.controller';

import { RecordVitalsSchema, CorrectVitalSchema } from './vitals/vitals.schemas';
import * as vitalsCtrl from './vitals/vitals.controller';

import { OpdVitalsQueueQuerySchema, RecordOpdVitalsSchema } from './opd-vitals/opdVitals.schemas';
import * as opdVitalsCtrl from './opd-vitals/opdVitals.controller';

import { RecordIntakeSchema, RecordOutputSchema, RecordIoSchema, IoBalanceQuerySchema } from './intake-output/intakeOutput.schemas';
import * as intakeOutputCtrl from './intake-output/intakeOutput.controller';

import { InfusionEventSchema } from './mar/infusions.schemas';
import * as infusionsCtrl from './mar/infusions.controller';

import {
  GenerateScheduleSchema,
  AdministerDoseSchema,
  NotGivenDoseSchema,
  AdministerPrnSchema,
  RecordPrnEffectSchema,
  AdministerStatSchema,
  CorrectAdministrationSchema,
  ControlledDrugCountSchema,
  PreTransfusionCheckSchema,
  TransfusionReactionCheckSchema,
  CompleteTransfusionSchema,
  RecordVerbalOrderSchema,
  HoldDoseSchema,
  AcknowledgeChangeSchema,
  AwaitingPharmacySchema,
  MedicationRoundQuerySchema,
  ControlledDrugCloseSchema,
  ControlledDrugEntrySchema,
  UpdateTransfusionSchema,
} from './mar/mar.schemas';
import * as marCtrl from './mar/mar.controller';

import {
  CreateNursingTaskSchema,
  CollectSampleSchema,
  DelegateTaskSchema,
  MarkTaskNotDoneSchema,
  CarryOverTaskSchema,
  CreateCarePlanSchema,
  EvaluateCarePlanSchema,
  CollectSampleByOrderSchema,
} from './tasks/tasks.schemas';
import * as tasksCtrl from './tasks/tasks.controller';

import {
  InsertDeviceSchema,
  CheckDeviceSchema,
  RemoveDeviceSchema,
  WoundAssessmentSchema,
  AttachWoundPhotoSchema,
} from './devices/devices.schemas';
import * as devicesCtrl from './devices/devices.controller';
import { nursePhotoUpload } from '../../../middleware/upload';

import {
  EmergencyTriageSchema,
  CodeBlueEventSchema,
  CrashCartInspectionSchema,
} from './emergency/emergency.schemas';
import * as emergencyCtrl from './emergency/emergency.controller';

import {
  PreOpChecklistSchema,
  WhoSafetyChecklistSchema,
  OtCountsSchema,
  LogImplantsAndTimesSchema,
  PacuRecoveryAssessmentSchema,
  SignInSchema,
  TimeOutSchema,
  SignOutSchema,
  OtTimesSchema,
  OtImplantsSchema,
  OtConsumablesSchema,
  RecoveryHandoverSchema,
} from './ot/ot.schemas';
import * as otCtrl from './ot/ot.controller';

import {
  RecordIcuChartSchema,
  RecordNicuChartSchema,
  IcuFlowSheetQuerySchema,
  NicuFlowSheetQuerySchema,
} from './icu/icu.schemas';
import * as icuCtrl from './icu/icu.controller';

import {
  PartographEntrySchema,
  DeliveryRecordSchema,
  PostnatalEntrySchema,
} from './labour/labour.schemas';
import * as labourCtrl from './labour/labour.controller';

import { DialysisSessionSchema, DaycareCheckInSchema, IntraSessionVitalsSchema, DaycareListQuerySchema } from './daycare/daycare.schemas';
import * as daycareCtrl from './daycare/daycare.controller';

import {
  DischargeEducationSchema,
  NursingReadyDischargeSchema,
  LastOfficesSchema,
  BelongingsHandoverSchema,
  BodyHandoverSchema,
} from './discharge/discharge.schemas';
import * as dischargeCtrl from './discharge/discharge.controller';

import {
  CreateIncidentSchema,
  ReviewIncidentSchema,
} from './incidents/incidents.schemas';
import * as incidentsCtrl from './incidents/incidents.controller';

import * as dashboardCtrl from './dashboard/dashboard.controller';
import * as updatesCtrl from './updates/updates.controller';
import * as reportsCtrl from './reports/reports.controller';
import { DowntimeBatchEntrySchema } from './downtime/downtime.schemas';
import * as downtimeCtrl from './downtime/downtime.controller';

import { RecordAssessmentSchema, RecordNursingNoteSchema } from './assessments/assessments.schemas';
import * as assessmentsCtrl from './assessments/assessments.controller';

import { CreateIndentSchema, ReturnMedicinesSchema, UseConsumableSchema, IndentListQuerySchema } from './indents/indents.schemas';
import * as indentsCtrl from './indents/indents.controller';

import { AcknowledgeAlertSchema, EscalatePatientSchema, EscalationResponseSchema } from './alerts/alerts.schemas';
import * as alertsCtrl from './alerts/alerts.controller';

import { CreateHandoverSchema, AcknowledgeHandoverSchema, CloseShiftSchema } from './handover/handover.schemas';
import * as handoverCtrl from './handover/handover.controller';


import { z } from 'zod';

const BreakGlassSchema = z.object({
  body: z.object({
    reason: z.string().min(5, 'A clinical reason of at least 5 characters is required'),
    patientId: z.string().uuid().optional(),
  }),
});

const router = Router();

// Base Nurse Middleware Pipeline (PART T2):
// authenticate -> tenantContext -> requirePasswordChanged -> requireHospitalActive -> authorize -> branchScope
router.use(
  authenticate,
  tenantContext,
  requirePasswordChanged,
  requireHospitalActive,
  nurseAuthorize, // per route: 'nursing' or area module, action from method (common/nurseAuthorize.ts)
  branchScope,
);

// ─────────────────────────────────────────────────────────────────────────────
// AUTH & ACCESS CONTROLS (PHASE 1)
// ─────────────────────────────────────────────────────────────────────────────

// Second-person verification endpoint (double-check / witness confirmation token)
router.post(
  '/auth/confirm',
  validate(NurseAuthConfirmSchema),
  authConfirmCtrl.confirmSecondPerson,
);

// Emergency break-glass access (PART T2, T4)
router.post(
  '/patients/:id/break-glass',
  validate(BreakGlassSchema),
  breakGlassCtrl.postNurseBreakGlass,
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 2: BED ASSIGNMENT, STAFFING, WARD BOARD, WORKSPACE & ADMISSIONS
// ─────────────────────────────────────────────────────────────────────────────

// 1. Staffing & Bed Assignment (Charge Nurse / Superintendent)
router.get('/staffing', staffingCtrl.getStaffingHandler);
router.post('/assignments', validate(CreateAssignmentSchema), staffingCtrl.createAssignmentHandler);
router.patch('/assignments/:id', validate(UpdateAssignmentSchema), staffingCtrl.updateAssignmentHandler);
router.post('/assignments/:id/end', staffingCtrl.endAssignmentHandler);
router.post('/assignments/break-cover', validate(BreakCoverSchema), staffingCtrl.createBreakCoverHandler);
router.post('/staffing/absent', validate(MarkAbsentSchema), staffingCtrl.markAbsentHandler);

// 2. Ward Board
router.get('/ward-board', wardBoardCtrl.getWardBoardHandler);

// 3. My Patients & Nursing Workspace
router.get('/my-patients', patientsCtrl.getMyPatientsHandler);
router.get('/patients/:encounterId/workspace', nurseAccess('full'), patientsCtrl.getNursingWorkspaceHandler);
router.get('/encounters/:id/timeline', nurseAccess('full'), patientsCtrl.getEncounterTimelineHandler);
router.post('/encounters/:id/viewed', nurseAccess('full'), patientsCtrl.postEncounterViewedHandler);

// 4. Admissions & Transfers
router.get('/incoming', admissionsCtrl.getIncomingHandler);
router.post(
  '/beds/:bedId/receive',
  nurseAccess('full', { entity: 'bed', param: 'bedId' }),
  requireNurseCredential,
  validate(ReceiveBedSchema),
  admissionsCtrl.receiveBedHandler,
);
router.post(
  '/encounters/:id/transfer-handover',
  nurseAccess('full'),
  requireNurseCredential,
  validate(TransferHandoverSchema),
  admissionsCtrl.transferHandoverHandler,
);
router.get('/transfers/incoming', admissionsCtrl.getIncomingTransfersHandler);
router.post(
  '/transfers/:id/accept',
  nurseAccess('full', { entity: 'encounter', param: 'id' }),
  requireNurseCredential,
  validate(AcceptTransferSchema),
  admissionsCtrl.acceptTransferHandler,
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 3: VITALS, EWS, OPD VITALS, INTAKE/OUTPUT & INFUSIONS
// ─────────────────────────────────────────────────────────────────────────────

// 1. Bedside Vitals & EWS
router.post(
  '/encounters/:encounterId/vitals',
  nurseAccess('full'),
  requireNurseCredential,
  validate(RecordVitalsSchema),
  vitalsCtrl.postVitalsHandler,
);
router.get(
  '/encounters/:encounterId/vitals',
  nurseAccess('full'),
  vitalsCtrl.getVitalsHandler,
);
router.post(
  '/vitals/:observationId/correct',
  nurseAccess('full', { entity: 'observation', param: 'observationId' }),
  requireNurseCredential,
  validate(CorrectVitalSchema),
  vitalsCtrl.correctVitalHandler,
);
router.post(
  '/observations/:id/correct',
  nurseAccess('full', { entity: 'observation', param: 'id' }),
  requireNurseCredential,
  validate(CorrectVitalSchema),
  vitalsCtrl.correctVitalHandler,
);
router.get(
  '/vitals/due',
  vitalsCtrl.getDueVitalsHandler,
);


// 2. OPD Vitals Station Queue & Recording
router.get(
  '/opd-vitals/queue',
  validate(OpdVitalsQueueQuerySchema),
  opdVitalsCtrl.getOpdVitalsQueueHandler,
);
router.post(
  '/opd-vitals/:encounterId',
  nurseAccess('full'),
  requireNurseCredential,
  validate(RecordOpdVitalsSchema),
  opdVitalsCtrl.postOpdVitalsHandler,
);

// 3. Fluid Balance (Intake / Output)
router.post(
  '/encounters/:encounterId/intake',
  nurseAccess('full'),
  requireNurseCredential,
  validate(RecordIntakeSchema),
  intakeOutputCtrl.postIntakeHandler,
);
router.post(
  '/encounters/:encounterId/output',
  nurseAccess('full'),
  requireNurseCredential,
  validate(RecordOutputSchema),
  intakeOutputCtrl.postOutputHandler,
);
router.get(
  '/encounters/:encounterId/intake-output',
  nurseAccess('full'),
  intakeOutputCtrl.getIntakeOutputHandler,
);
router.post(
  '/encounters/:encounterId/io',
  nurseAccess('full'),
  requireNurseCredential,
  validate(RecordIoSchema),
  intakeOutputCtrl.postIoHandler,
);
router.get(
  '/encounters/:encounterId/io-balance',
  nurseAccess('full'),
  validate(IoBalanceQuerySchema),
  intakeOutputCtrl.getIoBalanceHandler,
);

// 4. Infusions, Titrations & Rate Changes
router.post(
  '/encounters/:encounterId/infusions',
  nurseAccess('full'),
  requireNurseCredential,
  validate(InfusionEventSchema),
  infusionsCtrl.postInfusionHandler,
);
router.post(
  '/encounters/:encounterId/infusions/:orderId/event',
  nurseAccess('full'),
  requireNurseCredential,
  validate(InfusionEventSchema),
  infusionsCtrl.postInfusionHandler,
);
router.get(
  '/encounters/:encounterId/infusions',
  nurseAccess('full'),
  infusionsCtrl.getInfusionsHandler,
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 4: MEDICATION CHART (MAR), TRANSFUSIONS, CONTROLLED DRUGS & VERBAL ORDERS
// ─────────────────────────────────────────────────────────────────────────────

// 1. MAR Chart & Scheduled Administration
router.get(
  '/encounters/:encounterId/mar',
  nurseAccess('full'),
  marCtrl.getMarChartHandler,
);
router.post(
  '/encounters/:encounterId/mar/schedule',
  nurseAccess('full'),
  requireNurseCredential,
  validate(GenerateScheduleSchema),
  marCtrl.generateScheduleHandler,
);
router.get(
  '/medication-round',
  validate(MedicationRoundQuerySchema),
  marCtrl.getMedicationRoundHandler,
);
// Spec paths /administrations/:id/...; the /mar/... paths are kept as aliases
const administrationAccess = nurseAccess('full', { entity: 'administration', param: 'administrationId' });
for (const base of ['/administrations', '/mar']) {
  router.post(
    `${base}/:administrationId/give`,
    administrationAccess,
    requireNurseCredential,
    validate(AdministerDoseSchema),
    marCtrl.postAdministerDoseHandler,
  );
  router.post(
    `${base}/:administrationId/not-given`,
    administrationAccess,
    requireNurseCredential,
    validate(NotGivenDoseSchema),
    marCtrl.postNotGivenHandler,
  );
  router.post(
    `${base}/:administrationId/hold`,
    administrationAccess,
    requireNurseCredential,
    validate(HoldDoseSchema),
    marCtrl.postHoldDoseHandler,
  );
  router.post(
    `${base}/:administrationId/prn-effect`,
    administrationAccess,
    requireNurseCredential,
    validate(RecordPrnEffectSchema),
    marCtrl.postPrnEffectHandler,
  );
  router.post(
    `${base}/:administrationId/acknowledge-change`,
    administrationAccess,
    validate(AcknowledgeChangeSchema),
    marCtrl.postAcknowledgeChangeHandler,
  );
  router.post(
    `${base}/:administrationId/awaiting-pharmacy`,
    administrationAccess,
    validate(AwaitingPharmacySchema),
    marCtrl.postAwaitingPharmacyHandler,
  );
  router.post(
    `${base}/:administrationId/correct`,
    administrationAccess,
    requireNurseCredential,
    validate(CorrectAdministrationSchema),
    marCtrl.postCorrectAdministrationHandler,
  );
}
for (const path of ['/encounters/:encounterId/prn', '/encounters/:encounterId/mar/prn']) {
  router.post(path, nurseAccess('full'), requireNurseCredential, validate(AdministerPrnSchema), marCtrl.postAdministerPrnHandler);
}
for (const path of ['/encounters/:encounterId/stat', '/encounters/:encounterId/mar/stat']) {
  router.post(path, nurseAccess('full'), requireNurseCredential, validate(AdministerStatSchema), marCtrl.postAdministerStatHandler);
}

// 2. Controlled Drug Register Handover & Counting
router.get(
  '/controlled-drugs/ward/:wardId',
  marCtrl.getControlledDrugRegisterHandler,
);
router.get(
  '/controlled-drugs',
  marCtrl.getControlledDrugRegisterHandler,
);
router.post(
  '/controlled-drugs/count',
  requireNurseCredential,
  validate(ControlledDrugCountSchema),
  marCtrl.postControlledDrugCountHandler,
);
router.post(
  '/controlled-drugs/:id/close',
  requireNurseCredential,
  validate(ControlledDrugCloseSchema),
  marCtrl.postControlledDrugCloseHandler,
);
router.post(
  '/controlled-drugs/:id/entry',
  requireNurseCredential,
  validate(ControlledDrugEntrySchema),
  marCtrl.postControlledDrugEntryHandler,
);


// 3. Blood Transfusions
router.post(
  '/encounters/:encounterId/transfusions',
  nurseAccess('full'),
  requireNurseCredential,
  validate(PreTransfusionCheckSchema),
  marCtrl.postStartTransfusionHandler,
);
router.patch(
  '/transfusions/:administrationId',
  nurseAccess('full', { entity: 'administration', param: 'administrationId' }),
  requireNurseCredential,
  validate(UpdateTransfusionSchema),
  marCtrl.patchTransfusionHandler,
);
router.post(
  '/transfusions/:administrationId/reaction-check',
  nurseAccess('full', { entity: 'administration', param: 'administrationId' }),
  requireNurseCredential,
  validate(TransfusionReactionCheckSchema),
  marCtrl.postTransfusionReactionCheckHandler,
);
router.post(
  '/transfusions/:administrationId/complete',
  nurseAccess('full', { entity: 'administration', param: 'administrationId' }),
  requireNurseCredential,
  validate(CompleteTransfusionSchema),
  marCtrl.postCompleteTransfusionHandler,
);

// 4. Doctor Verbal Orders
router.post(
  '/encounters/:encounterId/verbal-orders',
  nurseAccess('full'),
  requireNurseCredential,
  validate(RecordVerbalOrderSchema),
  marCtrl.postRecordVerbalOrderHandler,
);
router.post(
  '/verbal-orders/:orderId/cosign',
  marCtrl.postCosignVerbalOrderHandler,
);
router.get(
  '/verbal-orders/pending',
  marCtrl.getPendingVerbalOrdersHandler,
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 5: TASKS, CARE PLANS, DEVICES & WOUNDS
// ─────────────────────────────────────────────────────────────────────────────

// 1. Nursing Tasks & Sample Collection
router.get(
  '/tasks',
  tasksCtrl.getTasksHandler,
);
router.post(
  '/tasks',
  nurseAccess('full'),
  requireNurseCredential,
  validate(CreateNursingTaskSchema),
  tasksCtrl.createTaskHandler,
);
router.post(
  '/tasks/:taskId/complete',
  nurseAccess('full', { entity: 'task', param: 'taskId' }),
  requireNurseCredential,
  tasksCtrl.completeTaskHandler,
);
router.post(
  '/tasks/:taskId/done',
  nurseAccess('full', { entity: 'task', param: 'taskId' }),
  requireNurseCredential,
  tasksCtrl.completeTaskHandler,
);
router.post(
  '/tasks/:taskId/escalate',
  nurseAccess('full', { entity: 'task', param: 'taskId' }),
  requireNurseCredential,
  tasksCtrl.escalateTaskHandler,
);
router.post(
  '/tasks/:taskId/not-done',
  nurseAccess('full', { entity: 'task', param: 'taskId' }),
  requireNurseCredential,
  validate(MarkTaskNotDoneSchema),
  tasksCtrl.markTaskNotDoneHandler,
);
router.post(
  '/tasks/:taskId/delegate',
  nurseAccess('full', { entity: 'task', param: 'taskId' }),
  requireNurseCredential,
  validate(DelegateTaskSchema),
  tasksCtrl.delegateTaskHandler,
);
router.post(
  '/tasks/:taskId/carry-over',
  nurseAccess('full', { entity: 'task', param: 'taskId' }),
  requireNurseCredential,
  validate(CarryOverTaskSchema),
  tasksCtrl.carryOverTaskHandler,
);
router.post(
  '/tasks/:taskId/collect-sample',
  nurseAccess('full', { entity: 'task', param: 'taskId' }),
  requireNurseCredential,
  validate(CollectSampleSchema),
  tasksCtrl.collectSampleHandler,
);

// Sample Collections (Bedside)
router.get(
  '/sample-collections',
  tasksCtrl.getSampleCollectionsHandler,
);
router.post(
  '/sample-collections/:orderId/collect',
  nurseAccess('full', { entity: 'serviceOrder', param: 'orderId' }),
  requireNurseCredential,
  validate(CollectSampleByOrderSchema),
  tasksCtrl.collectSampleByOrderHandler,
);
router.post(
  '/sample-collections/:orderId/sent',
  nurseAccess('full', { entity: 'serviceOrder', param: 'orderId' }),
  requireNurseCredential,
  tasksCtrl.markSampleSentByOrderHandler,
);

// 2. Nursing Care Plans & Evaluations
router.get(
  '/encounters/:encounterId/care-plans',
  nurseAccess('full'),
  tasksCtrl.getCarePlansHandler,
);
router.post(
  '/encounters/:encounterId/care-plans',
  nurseAccess('full'),
  requireNurseCredential,
  validate(CreateCarePlanSchema),
  tasksCtrl.createCarePlanHandler,
);
router.post(
  '/encounters/:encounterId/care-plan',
  nurseAccess('full'),
  requireNurseCredential,
  validate(CreateCarePlanSchema),
  tasksCtrl.createCarePlanHandler,
);
router.post(
  '/encounters/:encounterId/care-plans/evaluate',
  nurseAccess('full'),
  requireNurseCredential,
  validate(EvaluateCarePlanSchema),
  tasksCtrl.evaluateCarePlanHandler,
);
router.post(
  '/care-plans/:noteId/evaluate',
  nurseAccess('full', { entity: 'clinicalNote', param: 'noteId' }),
  requireNurseCredential,
  validate(EvaluateCarePlanSchema),
  tasksCtrl.evaluateCarePlanHandler,
);

// 3. Clinical Assessments & Nursing Notes
router.post(
  '/encounters/:encounterId/assessments',
  nurseAccess('full'),
  requireNurseCredential,
  validate(RecordAssessmentSchema),
  assessmentsCtrl.recordAssessmentHandler,
);
router.get(
  '/encounters/:encounterId/assessments',
  nurseAccess('summary_only'),
  assessmentsCtrl.getAssessmentsHandler,
);
router.post(
  '/encounters/:encounterId/nursing-notes',
  nurseAccess('full'),
  requireNurseCredential,
  validate(RecordNursingNoteSchema),
  assessmentsCtrl.recordNursingNoteHandler,
);

// 4. Invasive Devices (Lines, Drains, Catheters) & Site Inspections
router.get(
  '/encounters/:encounterId/devices',
  nurseAccess('full'),
  devicesCtrl.getDevicesHandler,
);
router.post(
  '/encounters/:encounterId/devices',
  nurseAccess('full'),
  requireNurseCredential,
  validate(InsertDeviceSchema),
  devicesCtrl.insertDeviceHandler,
);
router.post(
  '/devices/:deviceId/check',
  nurseAccess('full', { entity: 'device', param: 'deviceId' }),
  requireNurseCredential,
  validate(CheckDeviceSchema),
  devicesCtrl.checkDeviceHandler,
);
router.post(
  '/devices/:deviceId/remove',
  nurseAccess('full', { entity: 'device', param: 'deviceId' }),
  requireNurseCredential,
  validate(RemoveDeviceSchema),
  devicesCtrl.removeDeviceHandler,
);

// 5. Wound Staging, Assessments & Photos
router.post(
  '/encounters/:encounterId/wounds',
  nurseAccess('full'),
  requireNurseCredential,
  validate(WoundAssessmentSchema),
  devicesCtrl.recordWoundHandler,
);
router.post(
  '/devices/:deviceId/photos',
  nurseAccess('full', { entity: 'device', param: 'deviceId' }),
  requireNurseCredential,
  nursePhotoUpload.single('photo'),
  validate(AttachWoundPhotoSchema),
  devicesCtrl.attachWoundPhotoHandler,
);
router.post(
  '/devices/:deviceId/photo',
  nurseAccess('full', { entity: 'device', param: 'deviceId' }),
  requireNurseCredential,
  nursePhotoUpload.single('photo'),
  validate(AttachWoundPhotoSchema),
  devicesCtrl.attachWoundPhotoHandler,
);

// 6. Ward Indents, Medicine Returns & Consumables
router.post(
  '/indents',
  requireNurseCredential,
  validate(CreateIndentSchema),
  indentsCtrl.createIndentHandler,
);
router.get(
  '/indents',
  validate(IndentListQuerySchema),
  indentsCtrl.getIndentsHandler,
);
router.post(
  '/indents/:indentId/approve',
  requireNurseCredential,
  indentsCtrl.approveIndentHandler,
);
router.post(
  '/indents/:indentId/receive',
  requireNurseCredential,
  indentsCtrl.receiveIndentHandler,
);
router.post(
  '/returns',
  nurseAccess('full'),
  requireNurseCredential,
  validate(ReturnMedicinesSchema),
  indentsCtrl.returnMedicinesHandler,
);
router.post(
  '/consumables/use',
  nurseAccess('full'),
  requireNurseCredential,
  validate(UseConsumableSchema),
  indentsCtrl.useConsumableHandler,
);


// ─────────────────────────────────────────────────────────────────────────────
// EMERGENCY, TRIAGE & CRASH CART (PHASE 6)
// ─────────────────────────────────────────────────────────────────────────────

// 1. Live Emergency Board
router.get('/emergency/board', emergencyCtrl.getEmergencyBoardHandler);

// 2. Triage Assessment
router.post(
  '/emergency/:encounterId/triage',
  nurseAccess('full'),
  requireNurseCredential,
  validate(EmergencyTriageSchema),
  emergencyCtrl.recordTriageAssessmentHandler,
);

// 3. Resuscitation & Code Blue
router.post(
  '/emergency/:encounterId/code-blue',
  nurseAccess('full'),
  requireNurseCredential,
  validate(CodeBlueEventSchema),
  emergencyCtrl.recordCodeBlueEventHandler,
);
router.post(
  '/encounters/:encounterId/code-blue',
  nurseAccess('full'),
  requireNurseCredential,
  validate(CodeBlueEventSchema),
  emergencyCtrl.recordCodeBlueEventHandler,
);
router.get(
  '/emergency/:encounterId/code-blue',
  nurseAccess('summary_only'),
  emergencyCtrl.getCodeBlueEventHandler,
);

// 4. Daily Crash Cart Inspection & Tamper Seal Verification
router.post(
  '/emergency/crash-cart/inspection',
  requireNurseCredential,
  validate(CrashCartInspectionSchema),
  emergencyCtrl.recordCrashCartInspectionHandler,
);
router.get(
  '/emergency/crash-cart/inspections',
  emergencyCtrl.getCrashCartInspectionsHandler,
);

// 5. Emergency Belongings Handover
router.post(
  '/emergency/:encounterId/belongings',
  nurseAccess('full'),
  requireNurseCredential,
  validate(BelongingsHandoverSchema),
  dischargeCtrl.recordBelongingsHandoverHandler,
);

// ─────────────────────────────────────────────────────────────────────────────
// ALERTS, ESCALATION & SHIFT HANDOVER
// ─────────────────────────────────────────────────────────────────────────────

// Alerts & Clinical Escalation
router.get(
  '/alerts',
  alertsCtrl.getNurseAlertsHandler,
);
router.post(
  '/alerts/:alertId/acknowledge',
  validate(AcknowledgeAlertSchema),
  alertsCtrl.acknowledgeAlertHandler,
);
router.post(
  '/encounters/:encounterId/escalate',
  nurseAccess('full'),
  requireNurseCredential,
  validate(EscalatePatientSchema),
  alertsCtrl.escalatePatientHandler,
);
router.post(
  '/encounters/:encounterId/escalations/:alertId/response',
  nurseAccess('full'),
  requireNurseCredential,
  validate(EscalationResponseSchema),
  alertsCtrl.escalationResponseHandler,
);

// SBAR Shift Handover & Shift Close
router.get(
  '/handovers/draft',
  handoverCtrl.getDraftHandoverHandler,
);
router.post(
  '/handovers',
  requireNurseCredential,
  validate(CreateHandoverSchema),
  handoverCtrl.createHandoverHandler,
);
router.get(
  '/handovers/pending',
  handoverCtrl.getPendingHandoversHandler,
);
router.post(
  '/handovers/:handoverId/acknowledge',
  requireNurseCredential,
  validate(AcknowledgeHandoverSchema),
  handoverCtrl.acknowledgeHandoverHandler,
);
router.post(
  '/shift/close',
  requireNurseCredential,
  validate(CloseShiftSchema),
  handoverCtrl.closeShiftHandler,
);

// ─────────────────────────────────────────────────────────────────────────────
// OPERATING THEATRE (OT) & PACU RECOVERY (PHASE 7)
// ─────────────────────────────────────────────────────────────────────────────

// Today's OT Surgeries
router.get('/ot/today', otCtrl.getTodaySurgeriesHandler);

// Pre-Op Checklist
router.post(
  '/surgeries/:surgeryId/preop-checklist',
  nurseAccess('full', { entity: 'surgery', param: 'surgeryId' }),
  requireNurseCredential,
  validate(PreOpChecklistSchema),
  otCtrl.recordPreOpChecklistHandler,
);

// WHO Surgical Safety Checklist (Sign-In, Time-Out, Sign-Out)
router.post(
  '/surgeries/:surgeryId/who-checklist',
  nurseAccess('full', { entity: 'surgery', param: 'surgeryId' }),
  requireNurseCredential,
  validate(WhoSafetyChecklistSchema),
  otCtrl.recordWhoSafetyChecklistHandler,
);
router.post(
  '/surgeries/:surgeryId/ot/sign-in',
  nurseAccess('full', { entity: 'surgery', param: 'surgeryId' }),
  requireNurseCredential,
  validate(SignInSchema),
  otCtrl.recordSignInHandler,
);
router.post(
  '/surgeries/:surgeryId/ot/time-out',
  nurseAccess('full', { entity: 'surgery', param: 'surgeryId' }),
  requireNurseCredential,
  validate(TimeOutSchema),
  otCtrl.recordTimeOutHandler,
);
router.post(
  '/surgeries/:surgeryId/ot/sign-out',
  nurseAccess('full', { entity: 'surgery', param: 'surgeryId' }),
  requireNurseCredential,
  validate(SignOutSchema),
  otCtrl.recordSignOutHandler,
);

// OT Instrument, Sponge, and Needle Counts
router.post(
  '/surgeries/:surgeryId/counts',
  nurseAccess('full', { entity: 'surgery', param: 'surgeryId' }),
  requireNurseCredential,
  validate(OtCountsSchema),
  otCtrl.recordOtCountsHandler,
);
router.post(
  '/surgeries/:surgeryId/ot/counts',
  nurseAccess('full', { entity: 'surgery', param: 'surgeryId' }),
  requireNurseCredential,
  validate(OtCountsSchema),
  otCtrl.recordOtCountsHandler,
);

// Surgical Times, Implants & Consumables
router.post(
  '/surgeries/:surgeryId/implants-and-times',
  nurseAccess('full', { entity: 'surgery', param: 'surgeryId' }),
  requireNurseCredential,
  validate(LogImplantsAndTimesSchema),
  otCtrl.logImplantsAndTimesHandler,
);
router.post(
  '/surgeries/:surgeryId/ot/consumables',
  nurseAccess('full', { entity: 'surgery', param: 'surgeryId' }),
  requireNurseCredential,
  validate(OtConsumablesSchema),
  otCtrl.recordOtConsumablesHandler,
);
router.post(
  '/surgeries/:surgeryId/ot/implants',
  nurseAccess('full', { entity: 'surgery', param: 'surgeryId' }),
  requireNurseCredential,
  validate(OtImplantsSchema),
  otCtrl.logImplantsAndTimesHandler,
);
router.post(
  '/surgeries/:surgeryId/ot/times',
  nurseAccess('full', { entity: 'surgery', param: 'surgeryId' }),
  requireNurseCredential,
  validate(OtTimesSchema),
  otCtrl.logImplantsAndTimesHandler,
);

// PACU Recovery Assessment & Aldrete Scoring
router.post(
  '/surgeries/:surgeryId/recovery-assessment',
  nurseAccess('full', { entity: 'surgery', param: 'surgeryId' }),
  requireNurseCredential,
  validate(PacuRecoveryAssessmentSchema),
  otCtrl.recordPacuRecoveryAssessmentHandler,
);
router.post(
  '/surgeries/:surgeryId/recovery',
  nurseAccess('full', { entity: 'surgery', param: 'surgeryId' }),
  requireNurseCredential,
  validate(PacuRecoveryAssessmentSchema),
  otCtrl.recordPacuRecoveryAssessmentHandler,
);
router.post(
  '/surgeries/:surgeryId/recovery/handover',
  nurseAccess('full', { entity: 'surgery', param: 'surgeryId' }),
  requireNurseCredential,
  validate(RecoveryHandoverSchema),
  otCtrl.recordRecoveryHandoverHandler,
);


// ─────────────────────────────────────────────────────────────────────────────
// ICU & NICU FLOW SHEETS (PHASE 7)
// ─────────────────────────────────────────────────────────────────────────────

// ICU Chart & Mechanical Ventilator
router.post(
  '/icu/chart/:encounterId',
  nurseAccess('full'),
  requireNurseCredential,
  validate(RecordIcuChartSchema),
  icuCtrl.recordIcuChartHandler,
);
router.get(
  '/icu/chart/:encounterId',
  nurseAccess('summary_only'),
  validate(IcuFlowSheetQuerySchema),
  icuCtrl.getIcuFlowSheetHandler,
);

// NICU Chart (Feeds, Weights, Phototherapy)
router.post(
  '/nicu/chart/:encounterId',
  nurseAccess('full'),
  requireNurseCredential,
  validate(RecordNicuChartSchema),
  icuCtrl.recordNicuChartHandler,
);
router.get(
  '/nicu/chart/:encounterId',
  nurseAccess('summary_only'),
  validate(NicuFlowSheetQuerySchema),
  icuCtrl.getNicuFlowSheetHandler,
);

// ─────────────────────────────────────────────────────────────────────────────
// LABOUR ROOM & DELIVERY (PHASE 8)
// ─────────────────────────────────────────────────────────────────────────────

// Partograph Progression
router.post(
  '/labour/partograph/:encounterId',
  nurseAccess('full'),
  requireNurseCredential,
  validate(PartographEntrySchema),
  labourCtrl.recordPartographEntryHandler,
);
router.post(
  '/encounters/:encounterId/partograph',
  nurseAccess('full'),
  requireNurseCredential,
  validate(PartographEntrySchema),
  labourCtrl.recordPartographEntryHandler,
);
router.get(
  '/labour/partograph/:encounterId',
  nurseAccess('summary_only'),
  labourCtrl.getPartographTimelineHandler,
);
router.get(
  '/encounters/:encounterId/partograph',
  nurseAccess('summary_only'),
  labourCtrl.getPartographTimelineHandler,
);

// Childbirth Delivery Record & Newborn Link
router.post(
  '/labour/delivery/:encounterId',
  nurseAccess('full'),
  requireNurseCredential,
  validate(DeliveryRecordSchema),
  labourCtrl.recordDeliveryHandler,
);
router.post(
  '/encounters/:encounterId/delivery-nursing',
  nurseAccess('full'),
  requireNurseCredential,
  validate(DeliveryRecordSchema),
  labourCtrl.recordDeliveryHandler,
);
router.post(
  '/encounters/:encounterId/newborn',
  nurseAccess('full'),
  requireNurseCredential,
  validate(DeliveryRecordSchema),
  labourCtrl.registerNewbornHandler,
);

// Postnatal mother / baby checks
router.post(
  '/encounters/:encounterId/postnatal',
  nurseAccess('full'),
  requireNurseCredential,
  validate(PostnatalEntrySchema),
  labourCtrl.recordPostnatalEntryHandler,
);

// ─────────────────────────────────────────────────────────────────────────────
// DIALYSIS & DAY-CARE (PHASE 8)
// ─────────────────────────────────────────────────────────────────────────────

// Day-Care & Hemodialysis Sessions List
router.get(
  '/daycare/sessions',
  validate(DaycareListQuerySchema),
  daycareCtrl.getDaycareSessionsHandler,
);

// Day-care check-in and intra-session vitals series
router.post(
  '/daycare/:encounterId/check-in',
  nurseAccess('full'),
  requireNurseCredential,
  validate(DaycareCheckInSchema),
  daycareCtrl.checkInDaycareHandler,
);
router.post(
  '/daycare/:encounterId/vitals',
  nurseAccess('full'),
  requireNurseCredential,
  validate(IntraSessionVitalsSchema),
  daycareCtrl.recordIntraSessionVitalsHandler,
);
router.get(
  '/daycare/:encounterId/vitals',
  nurseAccess('summary_only'),
  daycareCtrl.getSessionVitalsHandler,
);

// Hemodialysis Session Charting
router.post(
  '/dialysis/session/:encounterId',
  nurseAccess('full'),
  requireNurseCredential,
  validate(DialysisSessionSchema),
  daycareCtrl.recordDialysisSessionHandler,
);
router.post(
  '/daycare/:encounterId/session',
  nurseAccess('full'),
  requireNurseCredential,
  validate(DialysisSessionSchema),
  daycareCtrl.recordDialysisSessionHandler,
);
router.get(
  '/dialysis/session/:encounterId',
  nurseAccess('summary_only'),
  daycareCtrl.getDialysisHistoryHandler,
);

// ─────────────────────────────────────────────────────────────────────────────
// DISCHARGE & DEATH WORKFLOWS (PHASE 8)
// ─────────────────────────────────────────────────────────────────────────────

// Discharge Education Checklist
router.post(
  '/discharge/education/:encounterId',
  nurseAccess('full'),
  requireNurseCredential,
  validate(DischargeEducationSchema),
  dischargeCtrl.recordDischargeEducationHandler,
);
router.post(
  '/encounters/:encounterId/discharge-education',
  nurseAccess('full'),
  requireNurseCredential,
  validate(DischargeEducationSchema),
  dischargeCtrl.recordDischargeEducationHandler,
);

// Nursing Ready Discharge Clearance (encounters.discharge.tracker.nursing_ready)
router.post(
  '/discharge/nursing-ready/:encounterId',
  nurseAccess('full'),
  requireNurseCredential,
  validate(NursingReadyDischargeSchema),
  dischargeCtrl.markNursingReadyForDischargeHandler,
);
router.post(
  '/encounters/:encounterId/nursing-ready',
  nurseAccess('full'),
  requireNurseCredential,
  validate(NursingReadyDischargeSchema),
  dischargeCtrl.markNursingReadyForDischargeHandler,
);

// Last Offices Nursing Protocol
router.post(
  '/death/:encounterId/last-offices',
  nurseAccess('full'),
  requireNurseCredential,
  validate(LastOfficesSchema),
  dischargeCtrl.recordLastOfficesHandler,
);
router.post(
  '/encounters/:encounterId/last-offices',
  nurseAccess('full'),
  requireNurseCredential,
  validate(LastOfficesSchema),
  dischargeCtrl.recordLastOfficesHandler,
);

// Personal Belongings Handover Receipt
router.post(
  '/death/:encounterId/belongings',
  nurseAccess('full'),
  requireNurseCredential,
  validate(BelongingsHandoverSchema),
  dischargeCtrl.recordBelongingsHandoverHandler,
);

// Body Handover (Mortuary / Family)
router.post(
  '/death/:encounterId/body-handover',
  nurseAccess('full'),
  requireNurseCredential,
  validate(BodyHandoverSchema),
  dischargeCtrl.recordBodyHandoverHandler,
);
router.post(
  '/encounters/:encounterId/body-handover',
  nurseAccess('full'),
  requireNurseCredential,
  validate(BodyHandoverSchema),
  dischargeCtrl.recordBodyHandoverHandler,
);

// Universal Prints (Belongings, Body Handover, MAR, Handover)
router.get(
  '/encounters/:encounterId/prints/:template',
  nurseAccess('full'),
  reportsCtrl.getEncounterPrintTemplate,
);

// ─────────────────────────────────────────────────────────────────────────────
// INCIDENTS REPORTING (PHASE 8)
// ─────────────────────────────────────────────────────────────────────────────

// Report an Incident (fall, med error, needle stick, etc.)
router.post(
  '/incidents',
  requireNurseCredential,
  validate(CreateIncidentSchema),
  incidentsCtrl.createIncidentHandler,
);

// Review & Close Incident
router.post(
  '/incidents/:incidentId/review',
  validate(ReviewIncidentSchema),
  incidentsCtrl.reviewIncidentHandler,
);
router.patch(
  '/incidents/:incidentId/review',
  validate(ReviewIncidentSchema),
  incidentsCtrl.reviewIncidentHandler,
);

// List Incidents
router.get(
  '/incidents',
  incidentsCtrl.getIncidentsHandler,
);
router.get(
  '/incidents/:id',
  incidentsCtrl.getIncidentByIdHandler,
);

// ─────────────────────────────────────────────────────────────────────────────
// DASHBOARD & REAL-TIME UPDATES (PHASE 9)
// ─────────────────────────────────────────────────────────────────────────────

// Unit Dashboard
router.get('/dashboard', dashboardCtrl.getNurseDashboardHandler);

// Real-Time Polling Updates
router.get('/updates', updatesCtrl.getNurseRealtimeUpdatesHandler);

// ─────────────────────────────────────────────────────────────────────────────
// REPORTS & PDF GENERATION (PHASE 9)
// ─────────────────────────────────────────────────────────────────────────────

// Ward Census & Bed Occupancy Report PDF
router.get('/reports/ward-census', reportsCtrl.getWardCensusPdf);

// Inpatient 24h MAR Administration Sheet PDF
router.get('/reports/mar/:encounterId', nurseAccess('full'), reportsCtrl.getMarSheetPdf);

// SBAR Shift Handover Summary PDF
router.get('/reports/handover/:handoverId', reportsCtrl.getHandoverSummaryPdf);

// Personal Belongings & Body Handover PDF
router.get('/reports/belongings-body/:encounterId', nurseAccess('full'), reportsCtrl.getBelongingsAndBodyHandoverPdf);

// Universal Nurse Reports (census, dose-timeliness, vitals-compliance, etc.)
router.get('/reports/:report', reportsCtrl.getNurseReportHandler);

// ─────────────────────────────────────────────────────────────────────────────
// OFFLINE DOWNTIME BACK-ENTRY (PHASE 9)
// ─────────────────────────────────────────────────────────────────────────────

// Downtime Ward List & MAR Snapshots
router.get('/downtime/ward-list', downtimeCtrl.getDowntimeWardList);
router.get('/downtime/mar', downtimeCtrl.getDowntimeMar);

// Batch downtime paper chart recovery entry
router.post(
  '/downtime/batch',
  requireNurseCredential,
  validate(DowntimeBatchEntrySchema),
  downtimeCtrl.postDowntimeBatch,
);
router.post(
  '/downtime/back-entry',
  requireNurseCredential,
  validate(DowntimeBatchEntrySchema),
  downtimeCtrl.postDowntimeBatch,
);

// Downtime reconciliation audit log
router.get('/downtime/audit-log', downtimeCtrl.getDowntimeLog);

export default router;

