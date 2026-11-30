import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { branchScope } from '../common/branchScope';
import { requireLabSubRole, requirePathologistCredential } from './common/labAccess';
import * as testMasterCtrl from './test-master/testMaster.controller';
import * as worklistCtrl from './worklist/worklist.controller';
import * as collectionCtrl from './collection/collection.controller';
import * as receiptCtrl from './receipt/receipt.controller';
import * as resultsCtrl from './results/results.controller';
import * as approvalCtrl from './approval/approval.controller';
import * as criticalCtrl from './critical/critical.controller';
import * as reportsCtrl from './reports/reports.controller';
import * as microCtrl from './microbiology/microbiology.controller';
import * as histoCtrl from './histopathology/histopathology.controller';
import * as outsourcedCtrl from './outsourced/outsourced.controller';
import * as qcCtrl from './qc/qc.controller';
import * as reagentsCtrl from './reagents/reagents.controller';
import * as bloodBankCtrl from './blood-bank/bloodBank.controller';
import * as homeCtrl from './home-collection/homeCollection.controller';
import * as handoverCtrl from './handover/handover.controller';
import * as dashboardCtrl from './dashboard/dashboard.controller';
import * as analyticsCtrl from './analytics/analytics.controller';
import * as interfaceCtrl from './interface/interface.controller';

const router = Router();

// ─── Analyser Interface Endpoints (Special Auth - Key Header) ─────────────────
router.get('/interface/worklist', interfaceCtrl.requireInterfaceAuth, interfaceCtrl.getWorklist);
router.post('/interface/results', interfaceCtrl.requireInterfaceAuth, interfaceCtrl.postResults);
router.post('/interface/qc', interfaceCtrl.requireInterfaceAuth, interfaceCtrl.postQc);

// Standard middleware pipeline for Lab Portal (PART T2)
router.use(authenticate, tenantContext, requireHospitalActive, hospitalAuthorize('lab', 'view'), branchScope);

// ─── Dashboard & Live Updates (Module 1) ──────────────────────────────────────
router.get('/dashboard', dashboardCtrl.getDashboard);
router.get('/updates', dashboardCtrl.getUpdates);

// ─── Worklist Endpoints (Module 2) ────────────────────────────────────────────
router.get('/worklist', worklistCtrl.getWorklist);
router.get('/stat-board', worklistCtrl.getStatBoard);
router.get('/orders/:id', worklistCtrl.getOrderDetails);
router.post('/orders/:id/cancel', hospitalAuthorize('lab', 'edit'), worklistCtrl.postCancelOrder);

// ─── Sample Collection Endpoints (Module 3) ───────────────────────────────────
router.get('/collection/queue', collectionCtrl.getCollectionQueue);
router.post('/collection/plan', collectionCtrl.postCollectionPlan);
router.post(
  '/collection/labels',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['phlebotomist', 'lab_technician']),
  collectionCtrl.postGenerateLabels,
);
router.post(
  '/collection/record',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['phlebotomist', 'lab_technician']),
  collectionCtrl.postCollectionRecord,
);
router.post(
  '/specimens/:barcode/collected',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['phlebotomist', 'lab_technician']),
  collectionCtrl.postSpecimenCollected,
);
router.post(
  '/specimens/:barcode/refused',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['phlebotomist', 'lab_technician']),
  collectionCtrl.postSpecimenRefused,
);
router.post(
  '/specimens/send',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['phlebotomist', 'lab_technician']),
  collectionCtrl.postSendSpecimens,
);

// ─── Sample Receipt Endpoints (Module 4) ──────────────────────────────────────
router.post('/receipt/scan', receiptCtrl.postScanBarcode);
router.post(
  '/specimens/:barcode/accept',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  receiptCtrl.postAcceptSpecimen,
);
router.post(
  '/specimens/:barcode/reject',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  receiptCtrl.postRejectSpecimen,
);
router.post(
  '/receipt/specimens/:barcode/reject',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  receiptCtrl.postRejectSpecimen,
);
router.post(
  '/receipt/specimens/:id/reject',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  receiptCtrl.postRejectSpecimen,
);
router.post(
  '/receipt/specimens/:barcode/accept',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  receiptCtrl.postAcceptSpecimen,
);
router.post(
  '/receipt/specimens/:id/accept',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  receiptCtrl.postAcceptSpecimen,
);
router.post(
  '/receipt/batch',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  receiptCtrl.postBatchAccept,
);
router.post(
  '/receipt/receive-batch',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  receiptCtrl.postBatchAccept,
);
router.patch(
  '/specimens/:barcode/storage',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  receiptCtrl.patchSpecimenStorage,
);

// ─── Result Entry Endpoints (Module 5) ────────────────────────────────────────
router.get('/orders/:id/entry', resultsCtrl.getOrderEntry);
router.get('/orders/:id/results', resultsCtrl.getOrderEntry);
router.post(
  '/orders/:id/results',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  resultsCtrl.postOrderResults,
);
router.post(
  '/results/:id/rerun',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  resultsCtrl.postResultRerun,
);
router.post(
  '/orders/:id/results/attachments',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  resultsCtrl.postResultAttachment,
);
router.post(
  '/orders/:id/verify',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  resultsCtrl.postVerifyOrder,
);

// ─── Approval & Report Lifecycles (Module 6) ──────────────────────────────────
router.get(
  '/approval/queue',
  requireLabSubRole(['pathologist']),
  approvalCtrl.getApprovalQueue,
);
router.post(
  '/orders/:id/approve',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  requirePathologistCredential,
  approvalCtrl.postApproveOrder,
);
router.post(
  '/approve-batch',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  requirePathologistCredential,
  approvalCtrl.postApproveBatch,
);
router.post(
  '/orders/:id/return',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  approvalCtrl.postReturnOrder,
);
router.post(
  '/orders/:id/addon-request',
  hospitalAuthorize('lab', 'edit'),
  approvalCtrl.postRequestAddon,
);
router.post(
  '/orders/:id/addon',
  hospitalAuthorize('lab', 'edit'),
  approvalCtrl.postRequestAddon,
);
router.post(
  '/reports/:id/amend',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  requirePathologistCredential,
  approvalCtrl.postAmendReport,
);
router.post(
  '/orders/:id/amend',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  requirePathologistCredential,
  approvalCtrl.postAmendReport,
);
router.post(
  '/reports/:id/release-patient',
  hospitalAuthorize('lab', 'edit'),
  approvalCtrl.postReleaseToPatient,
);
router.post(
  '/orders/:id/release-patient',
  hospitalAuthorize('lab', 'edit'),
  approvalCtrl.postReleaseToPatient,
);

// ─── Critical Values Governance (Module 7) ────────────────────────────────────
router.get('/critical', criticalCtrl.getCriticalList);
router.get('/critical/orders', criticalCtrl.getCriticalList);
router.post(
  '/reports/:id/critical-call',
  hospitalAuthorize('lab', 'edit'),
  criticalCtrl.postCriticalCall,
);
router.post(
  '/critical/orders/:id/call-log',
  hospitalAuthorize('lab', 'edit'),
  criticalCtrl.postCriticalCall,
);
router.post(
  '/orders/:id/critical-call',
  hospitalAuthorize('lab', 'edit'),
  criticalCtrl.postCriticalCall,
);
router.post(
  '/critical/:id/ack',
  hospitalAuthorize('lab', 'edit'),
  criticalCtrl.postCriticalAck,
);
router.post(
  '/critical/orders/:id/ack',
  hospitalAuthorize('lab', 'edit'),
  criticalCtrl.postCriticalAck,
);
router.post(
  '/orders/:id/critical-ack',
  hospitalAuthorize('lab', 'edit'),
  criticalCtrl.postCriticalAck,
);
router.post(
  '/critical/:id/re-alert',
  hospitalAuthorize('lab', 'edit'),
  criticalCtrl.postReAlert,
);
router.post(
  '/critical/orders/:id/re-alert',
  hospitalAuthorize('lab', 'edit'),
  criticalCtrl.postReAlert,
);
router.post(
  '/critical/:id/escalate',
  hospitalAuthorize('lab', 'edit'),
  criticalCtrl.postEscalate,
);
router.post(
  '/critical/orders/:id/escalate',
  hospitalAuthorize('lab', 'edit'),
  criticalCtrl.postEscalate,
);
router.post(
  '/orders/:id/critical-escalate',
  hospitalAuthorize('lab', 'edit'),
  criticalCtrl.postEscalate,
);

// ─── Reports & Cumulative Trends (Module 8) ───────────────────────────────────
router.get('/reports', reportsCtrl.getReportsList);
router.get('/reports/:id', reportsCtrl.getReportById);
router.get('/reports/:id/print', reportsCtrl.getPrintReport);
router.get('/reports/:id/pdf', reportsCtrl.getPrintReport);
router.post('/reports/:id/send', hospitalAuthorize('lab', 'edit'), reportsCtrl.postSendReport);
router.get('/patients/:id/cumulative', reportsCtrl.getPatientCumulative);
router.get('/reports/:id/cumulative-trend', reportsCtrl.getReportCumulative);

// ─── Microbiology Workflows (Module 9) ────────────────────────────────────────
router.get('/microbiology/cases', microCtrl.getMicroCases);
router.get('/microbiology/cases/:id', microCtrl.getMicroDetails);
router.post(
  '/orders/:id/micro/stage',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  microCtrl.postMicroStage,
);
router.post(
  '/microbiology/cases/:id/stage',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  microCtrl.postMicroStage,
);
router.post(
  '/microbiology/specimens/:id/stage',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  microCtrl.postMicroStage,
);
router.post(
  '/microbiology/specimens/:id/preliminary',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  (req, res, next) => {
    req.body = { ...req.body, isPreliminaryRelease: true, stage: req.body.stage || 'preliminary_growth' };
    return microCtrl.postMicroStage(req, res, next);
  },
);
router.post(
  '/orders/:id/micro/organism',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  microCtrl.postMicroOrganism,
);
router.post(
  '/microbiology/cases/:id/organism',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  microCtrl.postMicroOrganism,
);
router.post(
  '/microbiology/specimens/:id/identification',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  microCtrl.postMicroOrganism,
);
router.post(
  '/orders/:id/micro/sensitivity',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  microCtrl.postMicroSensitivity,
);
router.post(
  '/microbiology/cases/:id/sensitivity',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  microCtrl.postMicroSensitivity,
);
router.post(
  '/microbiology/specimens/:id/sensitivity',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  microCtrl.postMicroSensitivity,
);

// ─── Histopathology & Cytology Workflows (Module 10) ──────────────────────────
router.get('/histopathology/cases', histoCtrl.getHistoCases);
router.get('/histopathology/cases/:id', histoCtrl.getHistoCaseDetails);
router.get('/histo/cases', histoCtrl.getHistoCases);
router.post(
  '/orders/:id/histo/gross',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  histoCtrl.postHistoGross,
);
router.post(
  '/histopathology/cases/:id/gross',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  histoCtrl.postHistoGross,
);
router.post(
  '/orders/:id/histo/blocks',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  histoCtrl.postHistoBlocks,
);
router.post(
  '/histopathology/cases/:id/blocks',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  histoCtrl.postHistoBlocks,
);
router.post(
  '/orders/:id/histo/slides',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  histoCtrl.postHistoSlides,
);
router.post(
  '/histopathology/cases/:id/slides',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  histoCtrl.postHistoSlides,
);
router.post(
  '/orders/:id/histo/microscopy',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  histoCtrl.postHistoMicroscopy,
);
router.post(
  '/histopathology/cases/:id/microscopy',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  histoCtrl.postHistoMicroscopy,
);
router.post(
  '/orders/:id/histo/diagnosis',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  requirePathologistCredential,
  histoCtrl.postHistoDiagnosis,
);
router.post(
  '/histopathology/cases/:id/diagnosis',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  requirePathologistCredential,
  histoCtrl.postHistoDiagnosis,
);
router.get('/histo/blocks', histoCtrl.getHistoBlocks);
router.get('/histopathology/blocks', histoCtrl.getHistoBlocks);
router.post(
  '/histo/blocks/:id/retrieval',
  hospitalAuthorize('lab', 'edit'),
  histoCtrl.postBlockRetrieval,
);
router.post(
  '/histopathology/blocks/:id/retrieval',
  hospitalAuthorize('lab', 'edit'),
  histoCtrl.postBlockRetrieval,
);
router.post(
  '/histo/blocks/:id/return',
  hospitalAuthorize('lab', 'edit'),
  histoCtrl.postBlockReturn,
);
router.post(
  '/histopathology/blocks/:id/return',
  hospitalAuthorize('lab', 'edit'),
  histoCtrl.postBlockReturn,
);
router.patch(
  '/histo/blocks/:id/location',
  hospitalAuthorize('lab', 'edit'),
  histoCtrl.patchBlockLocation,
);
router.put(
  '/histo/blocks/:id/location',
  hospitalAuthorize('lab', 'edit'),
  histoCtrl.patchBlockLocation,
);
router.patch(
  '/histopathology/blocks/:id/location',
  hospitalAuthorize('lab', 'edit'),
  histoCtrl.patchBlockLocation,
);
router.put(
  '/histopathology/blocks/:id/location',
  hospitalAuthorize('lab', 'edit'),
  histoCtrl.patchBlockLocation,
);

// ─── Outsourced Tests Management (Module 11) ──────────────────────────────────
router.post(
  '/outsourced/dispatch',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  outsourcedCtrl.postDispatchOutsourced,
);
router.get('/outsourced', outsourcedCtrl.getOutsourcedOrders);
router.get('/outsourced/orders', outsourcedCtrl.getOutsourcedOrders);
router.post(
  '/orders/:id/outsourced-result',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  outsourcedCtrl.postOutsourcedResult,
);
router.post(
  '/outsourced/orders/:id/results',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  outsourcedCtrl.postOutsourcedResult,
);
router.post(
  '/outsourced/orders/:id/result',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  outsourcedCtrl.postOutsourcedResult,
);
router.post(
  '/outsourced/batches/:batchNo/receive-results',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  outsourcedCtrl.postReceiveBatchResults,
);

// ─── Quality Control & Equipment Management (Module 12) ───────────────────────
router.post(
  '/qc/runs',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  qcCtrl.postQcRun,
);
router.post(
  '/qc/run',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  qcCtrl.postQcRun,
);
router.get('/qc/runs', qcCtrl.getQcRuns);
router.get('/qc/levey-jennings', qcCtrl.getLeveyJennings);
router.get('/qc/status-today', qcCtrl.getQcStatusToday);
router.post(
  '/qc/runs/:id/accept',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  qcCtrl.postAcceptQcRun,
);
router.post(
  '/qc/override',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  requirePathologistCredential,
  qcCtrl.postQcOverride,
);
router.post(
  '/qc/eqas',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  qcCtrl.postEqasResult,
);
router.post(
  '/equipment/log',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  qcCtrl.postEquipmentLog,
);

// ─── Reagents & Consumables (Module 13) ───────────────────────────────────────
router.get('/reagents/stock', reagentsCtrl.getReagentStock);
router.post(
  '/reagents/indent',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  reagentsCtrl.postReagentIndent,
);
router.post(
  '/reagents/receive',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  reagentsCtrl.postReagentReceive,
);
router.post(
  '/reagents/:itemId/open',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  reagentsCtrl.postOpenLot,
);
router.post(
  '/reagents/:id/open',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  reagentsCtrl.postOpenLot,
);
router.post(
  '/reagents/consume',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['lab_technician', 'pathologist']),
  reagentsCtrl.postConsumeReagents,
);

// ─── Test Master Endpoints (Module 14) ─────────────────────────────────────────
router.get('/test-master', testMasterCtrl.getTestMaster);
router.get('/test-master/:code', testMasterCtrl.getTestByCode);
router.post(
  '/test-master',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  requirePathologistCredential,
  testMasterCtrl.postLocalTest,
);
router.put(
  '/test-master/:code',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  requirePathologistCredential,
  testMasterCtrl.putHospitalTest,
);
router.patch(
  '/test-master/:code',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  requirePathologistCredential,
  testMasterCtrl.putHospitalTest,
);
router.delete(
  '/test-master/:code',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist']),
  requirePathologistCredential,
  testMasterCtrl.deleteHospitalTest,
);

// ─── Blood Bank Endpoints (Module 15) ─────────────────────────────────────────
router.get(
  '/blood-bank/donors',
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.getDonors,
);
router.post(
  '/blood-bank/donors',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.postDonor,
);
router.get(
  '/blood-bank/donors/:id',
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.getDonorById,
);
router.post(
  '/blood-bank/donors/:id/screening',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.postDonorScreening,
);
router.post(
  '/blood-bank/donors/:id/bleed',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.postDonationBleed,
);

router.get(
  '/blood-bank/inventory',
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.getBloodInventory,
);
router.post(
  '/blood-bank/units/:id/tests',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.postUnitTests,
);
router.post(
  '/blood-bank/units/:id/release-quarantine',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.postReleaseQuarantine,
);
router.post(
  '/blood-bank/units/:id/components',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.postSeparateComponents,
);

router.get(
  '/blood-bank/requests',
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.getBloodRequests,
);
router.post(
  '/blood-bank/requests/:id/accept',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.postAcceptBloodRequest,
);
router.post(
  ['/blood-bank/crossmatch/:id/link-sample', '/blood-bank/crossmatches/:id/link-sample'],
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.postLinkSample,
);
router.post(
  ['/blood-bank/crossmatch/:id/group', '/blood-bank/crossmatches/:id/group'],
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.postRecordGroup,
);
router.post(
  ['/blood-bank/crossmatch/:id/test', '/blood-bank/crossmatches/:id/test'],
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.postCrossmatchTest,
);
router.post(
  ['/blood-bank/crossmatch/:id/reserve', '/blood-bank/crossmatches/:id/reserve'],
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.postReserveUnits,
);
router.post(
  ['/blood-bank/crossmatch/:id/issue', '/blood-bank/crossmatches/:id/issue'],
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.postIssueUnits,
);
router.post(
  ['/blood-bank/crossmatch/:id/emergency-issue', '/blood-bank/crossmatches/:id/emergency-issue'],
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['pathologist', 'blood_bank_technician']),
  bloodBankCtrl.postEmergencyIssue,
);

router.post(
  '/blood-bank/units/:id/return',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.postReturnUnit,
);
router.post(
  '/blood-bank/units/:id/discard',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.postDiscardUnit,
);
router.post(
  '/blood-bank/crossmatch/:id/reaction',
  hospitalAuthorize('lab', 'edit'),
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.postReactionInvestigation,
);
router.get(
  '/blood-bank/registers',
  requireLabSubRole(['blood_bank_technician', 'pathologist']),
  bloodBankCtrl.getBloodRegisters,
);

// ─── Home Phlebotomy Collection (Module 16) ───────────────────────────────────
router.get('/home-collections', homeCtrl.getHomeCollections);
router.post(
  '/home-collections',
  hospitalAuthorize('lab', 'edit'),
  homeCtrl.postBookHomeCollection,
);
router.post(
  ['/home-collections/:taskId/assign', '/home-collections/:id/assign'],
  hospitalAuthorize('lab', 'edit'),
  homeCtrl.postAssignPhlebotomist,
);
router.post(
  ['/home-collections/:taskId/start', '/home-collections/:id/start'],
  hospitalAuthorize('lab', 'edit'),
  homeCtrl.postStartTrip,
);
router.post(
  ['/home-collections/:taskId/collect', '/home-collections/:id/collect'],
  hospitalAuthorize('lab', 'edit'),
  homeCtrl.postRecordCollection,
);
router.post(
  ['/home-collections/:taskId/handover', '/home-collections/:id/handover'],
  hospitalAuthorize('lab', 'edit'),
  homeCtrl.postHandoverToLab,
);

// ─── Shift Handover & Continuity (Module 17) ──────────────────────────────────
router.get('/handover/draft', handoverCtrl.getHandoverDraft);
router.post(
  '/handover',
  hospitalAuthorize('lab', 'edit'),
  handoverCtrl.postLabHandover,
);
router.get('/handover', handoverCtrl.getLabHandovers);
router.get('/handover/:id', handoverCtrl.getLabHandoverById);
router.post(
  ['/handover/:id/acknowledge', '/handover/:id/ack'],
  hospitalAuthorize('lab', 'edit'),
  handoverCtrl.postAcknowledgeHandover,
);

// ─── Lab Analytics & Operational Reports (Module 18) ──────────────────────────
router.get('/analytics/:report', analyticsCtrl.getAnalyticsReport);

export default router;
