import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { branchScope } from '../common/branchScope';
import { validate } from '../../../middleware/validate';
import {
  radiologyAccess,
  requireRadiologySubRole,
  requireRadiologyCredential,
} from './common/radiologyAccess';
import * as equipmentCtrl from './equipment/equipment.controller';
import * as worklistCtrl from './worklist/worklist.controller';
import * as schedulingCtrl from './scheduling/scheduling.controller';
import * as safetyCtrl from './checkin-safety/checkinSafety.controller';
import { ScanController } from './scan/scan.controller';
import { PacsController, requirePacsKey, radiologyUpload } from './pacs/pacs.controller';
import { PortableController } from './portable/portable.controller';
import { ReportingController } from './reporting/reporting.controller';
import { ObstetricController } from './obstetric/obstetric.controller';
import { RadiationSafetyController } from './radiation-safety/radiationSafety.controller';
import { TeleradiologyController } from './teleradiology/teleradiology.controller';
import { RadiologyHandoverController } from './handover/handover.controller';
import { RadiologyDashboardController } from './dashboard/dashboard.controller';
import { RadiologyAnalyticsController } from './analytics/analytics.controller';
import {
  RegisterReadingPartnerSchema,
  DispatchStudySchema,
  ReceivePartnerReportSchema,
} from './teleradiology/teleradiology.schemas';
import {
  CreateHandoverSchema,
  AcknowledgeHandoverSchema,
} from './handover/handover.schemas';
import {
  CreateStaffDoseRecordSchema,
  BulkDoseRecordSchema,
  DoseQuerySchema,
} from './radiation-safety/radiationSafety.schemas';
import {
  CreateProcedureSchema,
  UpdateProcedureSchema,
  CreateImagingRoomSchema,
  UpdateImagingRoomSchema,
  MachineDownSchema,
  EquipmentLogSchema,
  StartupCheckSchema,
  QualityCheckSchema,
  KitCheckSchema,
} from './equipment/equipment.schemas';
import {
  CreateStudySchema,
  ScheduleStudySchema,
  RescheduleStudySchema,
  CancelStudySchema,
  SendPreparationSchema,
} from './scheduling/scheduling.schemas';
import {
  CheckInSchema,
  SafetyAnswersSchema,
  SafetyDecisionSchema,
  ConsentUploadSchema,
  ProtocolSchema,
} from './checkin-safety/checkinSafety.schemas';
import {
  StartScanSchema,
  ContrastLogSchema,
  ContrastReactionSchema,
  SedationSchema,
  DoseLogSchema,
  RepeatViewSchema,
  ConsumablesUsageSchema,
  KeyImagesSchema,
} from './scan/scan.schemas';
import { PortableRequestSchema, PortableAssignSchema } from './portable/portable.schemas';
import {
  DraftReportSchema,
  AddendumSchema,
  AmendReportSchema,
  CriticalCallSchema,
  CriticalAckSchema,
} from './reporting/reporting.schemas';
import {
  DraftFormFSchema,
  PatientDeclarationSchema,
  DoctorDeclarationSchema,
} from './obstetric/obstetric.schemas';

const router = Router();

// ─── PACS Interface Routes (Machine / Broker Authentication, No User Session) ─
router.get('/pacs/worklist', requirePacsKey, PacsController.getWorklist);
router.post('/pacs/study-received', requirePacsKey, PacsController.handleStudyReceived);

// ─── Standard User Middleware Stack (PART T2) ────────────────────────────────
router.use(authenticate, tenantContext, requirePasswordChanged, requireHospitalActive);

// ─── Radiology Dashboard (PART E Module 1) ───────────────────────────────────
router.get(
  '/dashboard',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  RadiologyDashboardController.getDashboard,
);

// ─── Worklist & Queues (PART E Module 2) ──────────────────────────────────────
router.get(
  '/worklist',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  worklistCtrl.getWorklist,
);

router.get(
  '/stat-board',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  worklistCtrl.getStatBoard,
);

router.get(
  '/reporting-queue',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  worklistCtrl.getReportingQueue,
);

router.get(
  '/orders/:id',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  worklistCtrl.getOrderRadiologyView,
);

router.post(
  '/orders/:id/cancel',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  worklistCtrl.postCancelOrder,
);

// ─── Scheduling & Studies (PART E Module 3) ──────────────────────────────────
router.post(
  '/studies',
  hospitalAuthorize('radiology', 'create'),
  branchScope,
  requireRadiologySubRole(['radiology_desk', 'radiologist']),
  validate(CreateStudySchema),
  schedulingCtrl.createStudy,
);

router.get(
  '/studies/:id',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  schedulingCtrl.getStudy,
);

router.get(
  ['/studies/:id/slots', '/scheduling/slots'],
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  schedulingCtrl.getAvailableSlots,
);

router.post(
  '/studies/:id/schedule',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_desk', 'radiologist']),
  validate(ScheduleStudySchema),
  schedulingCtrl.scheduleStudy,
);

router.post(
  '/studies/:id/reschedule',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_desk', 'radiologist']),
  validate(RescheduleStudySchema),
  schedulingCtrl.rescheduleStudy,
);

router.post(
  '/studies/:id/cancel',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_desk', 'radiologist']),
  validate(CancelStudySchema),
  schedulingCtrl.cancelStudy,
);

router.post(
  '/studies/:id/no-show',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_desk', 'radiologist']),
  schedulingCtrl.postNoShow,
);

router.post(
  ['/studies/walk-in', '/studies/:id/walk-in'],
  hospitalAuthorize('radiology', 'create'),
  branchScope,
  requireRadiologySubRole(['radiology_desk', 'radiologist']),
  schedulingCtrl.postWalkIn,
);

router.post(
  '/studies/:id/preparation/send',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_desk', 'radiologist']),
  validate(SendPreparationSchema),
  schedulingCtrl.sendPreparation,
);

// ─── Check-In & Safety Screening (PART E Module 4) ───────────────────────────
router.post(
  '/studies/:id/check-in',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_desk', 'radiology_technician', 'radiologist']),
  validate(CheckInSchema),
  safetyCtrl.checkIn,
);

router.get(
  ['/studies/:id/safety-checklist', '/studies/:id/safety-checklis'],
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  safetyCtrl.getSafetyChecklist,
);

router.post(
  ['/studies/:id/safety', '/studies/:id/safety/answers'],
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist']),
  validate(SafetyAnswersSchema),
  safetyCtrl.submitSafety,
);

router.post(
  '/studies/:id/safety/decision',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiologist']),
  requireRadiologyCredential,
  validate(SafetyDecisionSchema),
  safetyCtrl.postSafetyDecision,
);

router.post(
  '/studies/:id/consents',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_desk', 'radiology_technician', 'radiologist']),
  validate(ConsentUploadSchema),
  safetyCtrl.postConsent,
);

router.post(
  '/studies/:id/protocol',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiologist']),
  validate(ProtocolSchema),
  safetyCtrl.postProtocol,
);

// ─── Scan Execution, Monitoring & Consumables (PART E Module 5, Phase 3) ─────
router.post(
  ['/studies/:id/start-scan', '/studies/:id/start'],
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist']),
  validate(StartScanSchema),
  ScanController.startScan,
);

router.post(
  '/studies/:id/contrast',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist']),
  validate(ContrastLogSchema),
  ScanController.logContrast,
);

router.post(
  '/studies/:id/contrast-reaction',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist']),
  validate(ContrastReactionSchema),
  ScanController.recordContrastReaction,
);

router.post(
  '/studies/:id/sedation',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist']),
  validate(SedationSchema),
  ScanController.logSedation,
);

router.post(
  '/studies/:id/dose',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist']),
  validate(DoseLogSchema),
  ScanController.logDose,
);

router.post(
  '/studies/:id/repeats',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist']),
  validate(RepeatViewSchema),
  ScanController.logRepeatView,
);

router.post(
  '/studies/:id/consumables',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist']),
  validate(ConsumablesUsageSchema),
  ScanController.recordConsumables,
);

router.post(
  '/studies/:id/key-images',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist']),
  validate(KeyImagesSchema),
  ScanController.recordKeyImages,
);

router.post(
  ['/studies/:id/end-scan', '/studies/:id/end'],
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist']),
  ScanController.endScan,
);

// ─── PACS Viewer Link & Direct Upload Fallback ────────────────────────────────
router.get(
  '/studies/:id/viewer-link',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  PacsController.getViewerLink,
);

router.post(
  '/studies/:id/upload',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist', 'radiology_desk']),
  radiologyUpload.array('files', 20),
  PacsController.uploadFiles,
);

// ─── Portable / Bedside Imaging (PART E Module 7, Phase 3) ───────────────────
router.get(
  ['/portable', '/portable/requests'],
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  PortableController.listRequests,
);

router.post(
  ['/portable', '/portable/requests'],
  hospitalAuthorize('radiology', 'create'),
  branchScope,
  validate(PortableRequestSchema),
  PortableController.createRequest,
);

router.post(
  ['/portable/:id/assign', '/portable/requests/:id/assign'],
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist', 'radiology_desk']),
  validate(PortableAssignSchema),
  PortableController.assignTechnician,
);

// ─── Reporting, Preliminary & Critical Findings (PART E Module 6, Phase 4) ───
router.post(
  ['/studies/:id/reports', '/reports/draft'],
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiologist']),
  validate(DraftReportSchema),
  ReportingController.draftReport,
);

router.get(
  '/studies/:id/reports',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  ReportingController.getStudyReports,
);

router.get(
  '/reports/:id',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  ReportingController.getReport,
);

router.post(
  '/reports/:id/preliminary',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiologist']),
  requireRadiologyCredential,
  ReportingController.markPreliminary,
);

router.post(
  '/reports/:id/sign',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiologist']),
  requireRadiologyCredential,
  ReportingController.signReport,
);

router.post(
  '/reports/:id/addendum',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiologist']),
  requireRadiologyCredential,
  validate(AddendumSchema),
  ReportingController.addAddendum,
);

router.post(
  '/reports/:id/amend',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiologist']),
  requireRadiologyCredential,
  validate(AmendReportSchema),
  ReportingController.amendReport,
);

router.post(
  ['/studies/:id/critical-call', '/reports/:id/critical-call'],
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiologist', 'radiology_technician']),
  validate(CriticalCallSchema),
  ReportingController.recordCriticalCall,
);

router.post(
  '/studies/:id/critical-ack',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  validate(CriticalAckSchema),
  ReportingController.acknowledgeCriticalFinding,
);

// ─── Obstetric Ultrasound & PC-PNDT (PART E Module 8, Phase 5) ───────────────
router.get(
  ['/studies/:id/form-f', '/pcpndt/form-f/:id'],
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  ObstetricController.getFormF,
);

router.post(
  ['/studies/:id/form-f', '/pcpndt/form-f/draft', '/pcpndt/form-f/:id'],
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_desk', 'radiologist']),
  validate(DraftFormFSchema),
  ObstetricController.draftFormF,
);

router.post(
  ['/studies/:id/form-f/patient-declaration', '/pcpndt/form-f/:id/patient-declaration'],
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiology_desk', 'radiology_technician', 'radiologist']),
  validate(PatientDeclarationSchema),
  ObstetricController.signPatientDeclaration,
);

router.post(
  ['/studies/:id/form-f/doctor-declaration', '/pcpndt/form-f/:id/doctor-declaration'],
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiologist']),
  requireRadiologyCredential,
  validate(DoctorDeclarationSchema),
  ObstetricController.signDoctorDeclaration,
);

router.get(
  ['/studies/:id/form-f/pdf', '/pcpndt/form-f/:id/pdf'],
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  ObstetricController.downloadFormFPdf,
);

router.get(
  '/pcpndt/register',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  requireRadiologySubRole(['radiologist', 'radiology_desk']),
  ObstetricController.getPcpndtRegister,
);

router.get(
  '/pcpndt/register/pdf',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  requireRadiologySubRole(['radiologist', 'radiology_desk']),
  ObstetricController.exportPcpndtRegisterPdf,
);

router.get(
  '/pcpndt/register/csv',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  requireRadiologySubRole(['radiologist', 'radiology_desk']),
  ObstetricController.exportPcpndtRegisterCsv,
);

// ─── Procedures & Catalog (PART E Module 10) ──────────────────────────────────
router.post(
  '/procedures',
  hospitalAuthorize('radiology', 'create'),
  branchScope,
  requireRadiologySubRole(['radiologist']),
  validate(CreateProcedureSchema),
  equipmentCtrl.createProcedure,
);

router.get(
  '/procedures',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  equipmentCtrl.listProcedures,
);

router.get(
  ['/procedures/:id', '/procedures/:code'],
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  equipmentCtrl.getProcedure,
);

router.patch(
  ['/procedures/:id', '/procedures/:code'],
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiologist']),
  validate(UpdateProcedureSchema),
  equipmentCtrl.updateProcedure,
);

// ─── Rooms & Equipment (PART E Module 10) ─────────────────────────────────────
router.post(
  '/rooms',
  hospitalAuthorize('radiology', 'create'),
  branchScope,
  requireRadiologySubRole(['radiologist', 'radiology_desk']),
  validate(CreateImagingRoomSchema),
  equipmentCtrl.createRoom,
);

router.get(
  '/rooms',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  equipmentCtrl.listRooms,
);

router.get(
  '/rooms/:id',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  equipmentCtrl.getRoom,
);

router.patch(
  '/rooms/:id',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiologist', 'radiology_desk']),
  validate(UpdateImagingRoomSchema),
  equipmentCtrl.updateRoom,
);

router.post(
  '/rooms/:id/machines/:code/down',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  validate(MachineDownSchema),
  equipmentCtrl.postMachineDown,
);

router.post(
  '/rooms/:id/machines/:code/up',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  equipmentCtrl.postMachineUp,
);

router.get(
  '/rooms/:id/affected-bookings',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  equipmentCtrl.getAffectedBookings,
);

router.post(
  '/equipment/log',
  hospitalAuthorize('radiology', 'create'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist']),
  validate(EquipmentLogSchema),
  equipmentCtrl.logEquipment,
);

router.post(
  '/equipment/:code/startup-check',
  hospitalAuthorize('radiology', 'create'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist']),
  validate(StartupCheckSchema),
  equipmentCtrl.recordStartupCheck,
);

router.post(
  '/equipment/:code/quality-check',
  hospitalAuthorize('radiology', 'create'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist']),
  validate(QualityCheckSchema),
  equipmentCtrl.recordQualityCheck,
);

router.post(
  '/equipment/kit-check',
  hospitalAuthorize('radiology', 'create'),
  branchScope,
  requireRadiologySubRole(['radiology_technician', 'radiologist']),
  validate(KitCheckSchema),
  equipmentCtrl.recordKitCheck,
);

router.get(
  ['/equipment/log', '/equipment/logs'],
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  equipmentCtrl.getEquipmentLogs,
);

// ─── Radiation Safety & Staff Dose Monitoring (PART E Module 11) ──────────────
router.post(
  '/radiation-safety/dose-records',
  hospitalAuthorize('radiology', 'create'),
  branchScope,
  requireRadiologySubRole(['radiologist']),
  validate(CreateStaffDoseRecordSchema),
  RadiationSafetyController.recordDose,
);

router.post(
  '/radiation-safety/dose-records/bulk',
  hospitalAuthorize('radiology', 'create'),
  branchScope,
  requireRadiologySubRole(['radiologist']),
  validate(BulkDoseRecordSchema),
  RadiationSafetyController.recordBulkDoses,
);

router.get(
  '/radiation-safety/dose-records',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  requireRadiologySubRole(['radiologist', 'radiology_technician', 'radiology_desk']),
  RadiationSafetyController.listDoseRecords,
);

router.get(
  '/radiation-safety/dose-summary',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  requireRadiologySubRole(['radiologist', 'radiology_technician', 'radiology_desk']),
  RadiationSafetyController.getDoseSummary,
);

// ─── Teleradiology & Outsourced Reading (PART E Module 12) ───────────────────
router.get(
  '/teleradiology/partners',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  TeleradiologyController.listPartners,
);

router.get(
  '/teleradiology/partners/:id',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  TeleradiologyController.getPartner,
);

router.post(
  '/teleradiology/partners',
  hospitalAuthorize('radiology', 'create'),
  branchScope,
  requireRadiologySubRole(['radiologist']),
  validate(RegisterReadingPartnerSchema),
  TeleradiologyController.registerPartner,
);

router.post(
  '/studies/:id/teleradiology/dispatch',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiologist', 'radiology_desk']),
  validate(DispatchStudySchema),
  TeleradiologyController.dispatchStudy,
);

router.post(
  '/studies/:id/teleradiology/receive',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiologist', 'radiology_desk']),
  validate(ReceivePartnerReportSchema),
  TeleradiologyController.receivePartnerReport,
);

// ─── Shift Handover & Department State (PART E Module 13) ────────────────────
router.get(
  '/handover/summary',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  requireRadiologySubRole(['radiologist', 'radiology_technician', 'radiology_desk']),
  RadiologyHandoverController.getShiftSummary,
);

router.post(
  '/handover',
  hospitalAuthorize('radiology', 'create'),
  branchScope,
  requireRadiologySubRole(['radiologist', 'radiology_technician', 'radiology_desk']),
  validate(CreateHandoverSchema),
  RadiologyHandoverController.createHandover,
);

router.get(
  '/handover',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  requireRadiologySubRole(['radiologist', 'radiology_technician', 'radiology_desk']),
  RadiologyHandoverController.listHandovers,
);

router.post(
  '/handover/:id/acknowledge',
  hospitalAuthorize('radiology', 'edit'),
  branchScope,
  requireRadiologySubRole(['radiologist', 'radiology_technician', 'radiology_desk']),
  validate(AcknowledgeHandoverSchema),
  RadiologyHandoverController.acknowledgeHandover,
);

// ─── Radiology Analytics & Audits (PART E Module 14) ─────────────────────────
router.get(
  '/analytics/volume',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  RadiologyAnalyticsController.getVolume,
);

router.get(
  '/analytics/tat',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  RadiologyAnalyticsController.getTat,
);

router.get(
  '/analytics/machine-utilization',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  RadiologyAnalyticsController.getMachineUtilization,
);

router.get(
  '/analytics/repeats',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  RadiologyAnalyticsController.getRepeats,
);

router.get(
  '/analytics/contrast-reactions',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  RadiologyAnalyticsController.getContrastReactions,
);

router.get(
  '/analytics/radiation-dose',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  RadiologyAnalyticsController.getRadiationDose,
);

router.get(
  '/analytics/critical-findings',
  hospitalAuthorize('radiology', 'view'),
  branchScope,
  radiologyAccess,
  RadiologyAnalyticsController.getCriticalFindings,
);

export default router;
