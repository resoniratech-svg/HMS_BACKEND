import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { branchScope } from '../common/branchScope';
import { validate } from '../../../middleware/validate';
import {
  BreakGlassSchema,
  DelegationSchema,
  CreateAllergySchema,
  UpdateAllergySchema,
  CreateDiagnosisSchema,
  UpdateDiagnosisSchema,
  AddCareTeamMemberSchema,
  AddDocumentSchema,
  DoctorDiscountSchema,
} from './doctor.schemas';
import { patientAccess } from './common/patientAccess';
import { requireClinicalCredential } from './common/requireClinicalCredential';
import * as ctrl from './doctor.controller';

const router = Router();

// Base middleware pipeline (PART T2)
router.use(
  authenticate,
  tenantContext,
  requirePasswordChanged,
  requireHospitalActive,
  hospitalAuthorize('opd', 'view'),
  branchScope,
);

// Updates polling (PART T1, T4)
router.get('/updates', ctrl.getUpdates);

// Break-glass emergency access (PART T2, T4)
router.post('/patients/:id/break-glass', validate(BreakGlassSchema), ctrl.postBreakGlass);

// Last viewed tracker (PART T3, T4)
router.post('/encounters/:id/viewed', ctrl.postViewed);

// Current duty roster & covered patients (PART T4, T8)
router.get('/duty/current', ctrl.getCurrentDuty);
router.get('/duty/snapshot', ctrl.getDutySnapshot);

// Delegations (PART T2, T4)
router.get('/delegations', ctrl.listDelegations);
router.post('/delegations', validate(DelegationSchema), ctrl.createDelegation);
router.post('/delegations/:id/end', ctrl.endDelegation);
router.get('/delegations/:id/end', ctrl.endDelegation);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 2: PATIENT WORKSPACE & CLINICAL PROFILE
// ─────────────────────────────────────────────────────────────────────────────

// 1. Workspace Header & Summary
router.get('/patients/:id/header', patientAccess('summary_only'), ctrl.getPatientHeader);
router.get('/patients/:id/summary', patientAccess('full'), ctrl.getPatientSummary);

// 2. Timeline, Vitals & Intake/Output
router.get('/encounters/:id/timeline', patientAccess('full'), ctrl.getEncounterTimeline);
router.get('/encounters/:id/vitals', patientAccess('full'), ctrl.getEncounterVitals);
router.get('/encounters/:id/intake-output', patientAccess('full'), ctrl.getIntakeOutput);

// 3. Allergies
router.get('/patients/:id/allergies', patientAccess('summary_only'), ctrl.getPatientAllergies);
router.post(
  '/patients/:id/allergies',
  requireClinicalCredential,
  patientAccess('full'),
  validate(CreateAllergySchema),
  ctrl.postPatientAllergy,
);
router.patch(
  '/allergies/:id',
  requireClinicalCredential,
  validate(UpdateAllergySchema),
  ctrl.patchAllergy,
);

// 4. Diagnoses / Problem List
router.get('/encounters/:id/diagnoses', patientAccess('full'), ctrl.getDiagnoses);
router.get('/patients/:id/diagnoses', patientAccess('full'), ctrl.getDiagnoses);
router.post(
  '/encounters/:id/diagnoses',
  requireClinicalCredential,
  patientAccess('full'),
  validate(CreateDiagnosisSchema),
  ctrl.postDiagnosis,
);
router.post(
  '/patients/:id/diagnoses',
  requireClinicalCredential,
  patientAccess('full'),
  validate(CreateDiagnosisSchema),
  ctrl.postDiagnosis,
);
router.patch(
  '/diagnoses/:id',
  requireClinicalCredential,
  validate(UpdateDiagnosisSchema),
  ctrl.patchDiagnosis,
);

// 5. Care Team
router.get('/encounters/:id/care-team', patientAccess('full'), ctrl.getCareTeam);
router.post(
  '/encounters/:id/care-team',
  patientAccess('full'),
  validate(AddCareTeamMemberSchema),
  ctrl.postCareTeamMember,
);
router.delete(
  '/encounters/:encounterId/care-team/:userId',
  patientAccess('full'),
  ctrl.deleteCareTeamMember,
);

// 6. Documents & Scans
router.get('/encounters/:id/documents', patientAccess('full'), ctrl.getDocuments);
router.post(
  '/encounters/:id/documents',
  patientAccess('full'),
  validate(AddDocumentSchema),
  ctrl.postDocument,
);

// 7. Billing Summary & Discounts (read-only for doctor; discount action within limit)
router.get('/encounters/:id/billing-summary', patientAccess('full'), ctrl.getBillingSummary);
router.get('/encounters/:id/billing', patientAccess('full'), ctrl.getBillingSummary);
router.post(
  '/encounters/:id/discounts',
  patientAccess('full'),
  validate(DoctorDiscountSchema),
  ctrl.postDiscount,
);
router.post(
  '/encounters/:id/discount',
  patientAccess('full'),
  validate(DoctorDiscountSchema),
  ctrl.postDiscount,
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 3: CLINICAL NOTES & CO-SIGN WORKFLOW
// ─────────────────────────────────────────────────────────────────────────────

import {
  CreateNoteSchema,
  UpdateNoteSchema,
  SignNoteSchema,
  AmendNoteSchema,
  CosignNoteSchema,
  SaveNoteTemplateSchema,
} from './notes/notes.schemas';
import * as notesCtrl from './notes/notes.controller';

// Note Templates (must be before :id routes)
router.get('/notes/templates', notesCtrl.getTemplates);
router.post('/notes/templates', validate(SaveNoteTemplateSchema), notesCtrl.postSaveTemplate);
router.delete('/notes/templates/:id', notesCtrl.deleteTemplate);

// Co-sign Pending List
router.get('/notes/cosign-pending', notesCtrl.getPendingCosigns);

// Encounter Notes List
router.get('/encounters/:id/notes', patientAccess('full'), notesCtrl.getEncounterNotes);

// Clinical Note CRUD, Sign, Amend, Co-sign & PDF
router.post(
  '/notes',
  requireClinicalCredential,
  patientAccess('full'),
  validate(CreateNoteSchema),
  notesCtrl.postCreateNote,
);
router.get('/notes/:id', notesCtrl.getNoteById);
router.get('/notes/:id/pdf', notesCtrl.getNotePdf);
router.put(
  '/notes/:id',
  requireClinicalCredential,
  validate(UpdateNoteSchema),
  notesCtrl.putUpdateNote,
);
router.post(
  '/notes/:id/sign',
  requireClinicalCredential,
  validate(SignNoteSchema),
  notesCtrl.postSignNote,
);
router.post(
  '/notes/:id/amend',
  requireClinicalCredential,
  validate(AmendNoteSchema),
  notesCtrl.postAmendNote,
);
router.post(
  '/notes/:id/cosign',
  requireClinicalCredential,
  validate(CosignNoteSchema),
  notesCtrl.postCosignNote,
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 4: DIAGNOSTIC & CLINICAL ORDERS ENGINE
// ─────────────────────────────────────────────────────────────────────────────

import {
  CreateOrderSchema,
  BulkOrdersSchema,
  CriticalAckSchema,
  ReviewResultSchema,
  SaveOrderSetSchema,
  ConsultReplySchema,
} from './orders/orders.schemas';
import * as ordersCtrl from './orders/orders.controller';

// 1. Order Sets (Favourites)
router.get('/orders/order-sets', ordersCtrl.getOrderSets);
router.post('/orders/order-sets', validate(SaveOrderSetSchema), ordersCtrl.postSaveOrderSet);
router.delete('/orders/order-sets/:id', ordersCtrl.deleteOrderSet);
router.get('/order-sets', ordersCtrl.getOrderSets);
router.post('/order-sets', validate(SaveOrderSetSchema), ordersCtrl.postSaveOrderSet);
router.delete('/order-sets/:id', ordersCtrl.deleteOrderSet);

// 2. Consults pending list
router.get('/consults/pending', ordersCtrl.getPendingConsults);

// 3. Orders per Encounter
router.get('/encounters/:id/orders', patientAccess('full'), ordersCtrl.getEncounterOrders);
router.post(
  '/encounters/:id/order-sets/:orderSetId',
  patientAccess('full'),
  ordersCtrl.postApplyOrderSet,
);

// 4. Order Creation (single & bulk)
router.post(
  '/orders',
  requireClinicalCredential,
  patientAccess('full'),
  validate(CreateOrderSchema),
  ordersCtrl.postCreateOrder,
);
router.post(
  '/orders/bulk',
  requireClinicalCredential,
  patientAccess('full'),
  validate(BulkOrdersSchema),
  ordersCtrl.postBulkOrders,
);

// 5. Single Order actions (Get, Critical Ack, Doctor Review, Consult Reply)
router.get('/orders/:id', ordersCtrl.getOrderById);
router.post(
  '/orders/:id/critical-ack',
  requireClinicalCredential,
  validate(CriticalAckSchema),
  ordersCtrl.postCriticalAck,
);
router.post(
  '/orders/:id/review',
  requireClinicalCredential,
  validate(ReviewResultSchema),
  ordersCtrl.postReviewResult,
);
router.post(
  '/orders/:id/consult-reply',
  requireClinicalCredential,
  validate(ConsultReplySchema),
  ordersCtrl.postReplyConsult,
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 5: PRESCRIPTIONS & DRUG SAFETY ENGINE
// ─────────────────────────────────────────────────────────────────────────────

import {
  CreatePrescriptionSchema,
  CheckSafetySchema,
  ModifyOrderSchema,
  StopOrderSchema,
  HoldOrderSchema,
  SavePrescriptionTemplateSchema,
} from './prescriptions/prescriptions.schemas';
import * as rxCtrl from './prescriptions/prescriptions.controller';

// 1. Prescription Templates / Favourites
router.get('/prescriptions/favourites', rxCtrl.getTemplates);
router.post(
  '/prescriptions/favourites',
  validate(SavePrescriptionTemplateSchema),
  rxCtrl.postSaveTemplate,
);
router.delete('/prescriptions/favourites/:id', rxCtrl.deleteTemplate);

// 2. Pre-prescribing Drug Safety Check
router.post(
  '/prescriptions/check-safety',
  patientAccess('full'),
  validate(CheckSafetySchema),
  rxCtrl.postCheckSafety,
);
router.post(
  '/prescriptions/safety-check',
  patientAccess('full'),
  validate(CheckSafetySchema),
  rxCtrl.postCheckSafety,
);

// 3. Create Prescription (OPD, IPD, Discharge, Emergency)
router.post(
  '/prescriptions',
  patientAccess('full'),
  validate(CreatePrescriptionSchema),
  rxCtrl.postCreatePrescription,
);

// 4. Encounter Medications & Template Application
router.get(
  '/encounters/:id/prescriptions',
  patientAccess('full'),
  rxCtrl.getEncounterPrescriptions,
);
router.post(
  '/encounters/:id/prescriptions/apply-template/:templateId',
  patientAccess('full'),
  rxCtrl.postApplyTemplate,
);

// 5. Patient Active Medications Across Encounters
router.get(
  '/patients/:id/prescriptions/active',
  patientAccess('full'),
  rxCtrl.getActivePatientMedications,
);

// 6. Single Prescription Details & Official PDF
router.get('/prescriptions/:prescriptionNo/pdf', rxCtrl.getPrescriptionPdf);
router.get('/prescriptions/:part1/:part2/pdf', (req, res) => {
  (req.params as any).prescriptionNo = `${req.params.part1}/${req.params.part2}`;
  return rxCtrl.getPrescriptionPdf(req, res);
});
router.get('/prescriptions/:prescriptionNo', rxCtrl.getPrescriptionDetails);
router.get('/prescriptions/:part1/:part2', (req, res) => {
  (req.params as any).prescriptionNo = `${req.params.part1}/${req.params.part2}`;
  return rxCtrl.getPrescriptionDetails(req, res);
});

// 7. Active Medication Order Lifecycle (Modify, Stop, Hold, Resume)
router.post(
  '/prescriptions/orders/:id/modify',
  requireClinicalCredential,
  validate(ModifyOrderSchema),
  rxCtrl.postModifyOrder,
);
router.post(
  '/prescriptions/orders/:id/stop',
  requireClinicalCredential,
  validate(StopOrderSchema),
  rxCtrl.postStopOrder,
);
router.post(
  '/prescriptions/orders/:id/hold',
  requireClinicalCredential,
  validate(HoldOrderSchema),
  rxCtrl.postHoldOrder,
);
router.post(
  '/prescriptions/orders/:id/resume',
  requireClinicalCredential,
  rxCtrl.postResumeOrder,
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 6: EMERGENCY & WARD CARE / ROUNDS / HANDOVER
// ─────────────────────────────────────────────────────────────────────────────

import { EmergencyDispositionSchema } from './emergency/emergency.schemas';
import * as emCtrl from './emergency/emergency.controller';
import { CreateRoundNoteSchema, ReplyRoundNoteSchema } from './rounds/rounds.schemas';
import * as roundsCtrl from './rounds/rounds.controller';

// 1. Emergency Department Board & Actions
router.get('/emergency/board', emCtrl.getEmergencyBoard);
router.post('/emergency/:encounterId/take', emCtrl.postTakePatient);
router.post(
  '/emergency/:encounterId/disposition',
  requireClinicalCredential,
  validate(EmergencyDispositionSchema),
  emCtrl.postDisposition,
);

// 2. Ward Rounds & Progress Notes
router.get('/rounds/patients', roundsCtrl.getWardRounds);
router.post(
  '/rounds/notes',
  requireClinicalCredential,
  patientAccess('full'),
  validate(CreateRoundNoteSchema),
  roundsCtrl.postCreateRoundNote,
);
router.post(
  '/rounds/notes/:id/reply',
  requireClinicalCredential,
  validate(ReplyRoundNoteSchema),
  roundsCtrl.postReplyRoundNote,
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 7: SURGERY, ICU / NICU, DAY-CARE
// ─────────────────────────────────────────────────────────────────────────────

import {
  CreateSurgeryBookingSchema,
  UpdateSurgeryStatusSchema,
  CreatePacNoteSchema,
  RecordChecklistStepSchema,
  CreateOperationNoteSchema,
  CreateAnaesthesiaRecordSchema,
} from './surgery/surgery.schemas';
import * as surgCtrl from './surgery/surgery.controller';

import {
  CreateIcuDailyNoteSchema,
  LogDeviceTrackingSchema,
  LogTitrationSchema,
  CreateDeliveryNoteSchema,
  CreateNewbornExamSchema,
} from './icu/icu.schemas';
import * as icuCtrl from './icu/icu.controller';

import {
  CreateDaycarePlanSchema,
  CreateProcedureNoteSchema,
  DaycareDischargeAssessmentSchema,
} from './daycare/daycare.schemas';
import * as daycareCtrl from './daycare/daycare.controller';

// 1. Surgery & Operating Theater
router.post(
  '/surgeries',
  requireClinicalCredential,
  validate(CreateSurgeryBookingSchema),
  surgCtrl.postBookSurgery,
);
router.get('/surgeries', surgCtrl.getSurgeries);
router.get('/surgeries/:id', surgCtrl.getSurgery);
router.patch(
  '/surgeries/:id/status',
  requireClinicalCredential,
  validate(UpdateSurgeryStatusSchema),
  surgCtrl.patchSurgeryStatus,
);
router.post(
  '/surgeries/:id/pac',
  requireClinicalCredential,
  validate(CreatePacNoteSchema),
  surgCtrl.postPacNote,
);
router.post(
  '/surgeries/:id/checklist',
  requireClinicalCredential,
  validate(RecordChecklistStepSchema),
  surgCtrl.postChecklistStep,
);
router.post(
  '/surgeries/:id/operation-note',
  requireClinicalCredential,
  validate(CreateOperationNoteSchema),
  surgCtrl.postOperationNote,
);
router.post(
  '/surgeries/:id/anaesthesia-record',
  requireClinicalCredential,
  validate(CreateAnaesthesiaRecordSchema),
  surgCtrl.postAnaesthesiaRecord,
);

// 2. ICU / NICU & Maternity
router.post(
  '/icu/daily-assessment',
  requireClinicalCredential,
  validate(CreateIcuDailyNoteSchema),
  icuCtrl.postIcuDailyAssessment,
);
router.post(
  '/icu/device-tracking',
  requireClinicalCredential,
  validate(LogDeviceTrackingSchema),
  icuCtrl.postDeviceTracking,
);
router.post(
  '/icu/titration',
  requireClinicalCredential,
  validate(LogTitrationSchema),
  icuCtrl.postTitration,
);
router.post(
  '/maternity/delivery',
  requireClinicalCredential,
  validate(CreateDeliveryNoteSchema),
  icuCtrl.postDeliveryNote,
);
router.post(
  '/maternity/newborn-exam',
  requireClinicalCredential,
  validate(CreateNewbornExamSchema),
  icuCtrl.postNewbornExam,
);

// 3. Day-Care & Same-Day Procedures
router.post(
  '/daycare/plan',
  requireClinicalCredential,
  validate(CreateDaycarePlanSchema),
  daycareCtrl.postDaycarePlan,
);
router.post(
  '/daycare/procedure-note',
  requireClinicalCredential,
  validate(CreateProcedureNoteSchema),
  daycareCtrl.postProcedureNote,
);
router.post(
  '/daycare/discharge-assessment',
  requireClinicalCredential,
  validate(DaycareDischargeAssessmentSchema),
  daycareCtrl.postDaycareDischargeAssessment,
);

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 8: DISCHARGE, CO-SIGN QUEUE & CONSOLIDATED DASHBOARD
// ─────────────────────────────────────────────────────────────────────────────

import {
  DischargeAdviceSchema,
  CreateDischargeSummarySchema,
} from './discharge/discharge.schemas';
import * as dischargeCtrl from './discharge/discharge.controller';

import { CosignActionSchema } from './cosign/cosign.schemas';
import * as cosignCtrl from './cosign/cosign.controller';

import * as dashboardCtrl from './dashboard/dashboard.controller';

// 1. Consolidated Doctor Dashboard
router.get('/dashboard', dashboardCtrl.getDashboard);

// 2. Discharge Engine
router.post(
  '/discharge/advice',
  requireClinicalCredential,
  validate(DischargeAdviceSchema),
  dischargeCtrl.postDischargeAdvice,
);
router.get('/discharge/:encounterId/readiness', dischargeCtrl.getReadiness);
router.get('/discharge/:encounterId/summary-draft', dischargeCtrl.getSummaryDraft);
router.post(
  '/discharge/summary',
  requireClinicalCredential,
  validate(CreateDischargeSummarySchema),
  dischargeCtrl.postDischargeSummary,
);

// 3. Co-Sign Queue
router.get('/notes/cosign-pending', cosignCtrl.getCosignPendingNotes);
router.get('/cosign/pending', cosignCtrl.getCosignPendingNotes);
router.post(
  '/notes/:id/cosign',
  requireClinicalCredential,
  validate(CosignActionSchema),
  cosignCtrl.postActionCosignNote,
);
router.post(
  '/cosign/notes/:id',
  requireClinicalCredential,
  validate(CosignActionSchema),
  cosignCtrl.postActionCosignNote,
);
router.post(
  '/cosign/:id',
  requireClinicalCredential,
  validate(CosignActionSchema),
  cosignCtrl.postActionCosignNote,
);

export default router;


