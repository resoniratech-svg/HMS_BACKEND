import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { branchScope } from '../common/branchScope';
import { validate } from '../../../middleware/validate';
import { DutyRosterSchema } from '../doctor/doctor.schemas';
import { CreateObservationSetSchema, CorrectObservationSchema } from './observations/observations.schemas';
import * as dutyRosterCtrl from './duty-roster/dutyRoster.controller';
import * as obsCtrl from './observations/observations.controller';
import * as verbalOrderCtrl from '../nurse/mar/mar.controller';

const router = Router();

// Shared clinical endpoints middleware order (PART T1, T2)
router.use(authenticate, tenantContext, requireHospitalActive, branchScope);

// Duty roster endpoints
router.get(
  '/duty-roster',
  hospitalAuthorize('opd', 'view'),
  dutyRosterCtrl.listDutyRoster,
);

router.post(
  '/duty-roster',
  hospitalAuthorize('setup', 'edit'), // Admin-managed until HR portal
  validate(DutyRosterSchema),
  dutyRosterCtrl.createDutyRoster,
);

// Shared observations endpoints (PART T4.1, T8)
router.get(
  '/observations',
  hospitalAuthorize('opd', 'view'),
  obsCtrl.getObservations,
);

router.post(
  '/observations',
  hospitalAuthorize('opd', 'edit'),
  validate(CreateObservationSetSchema),
  obsCtrl.postObservations,
);

router.post(
  '/observations/:id/correct',
  hospitalAuthorize('opd', 'edit'),
  validate(CorrectObservationSchema),
  obsCtrl.postCorrectObservation,
);

// Verbal order co-sign by the ordering doctor (nurse enters the order; PART T4 / Module 6)
router.post(
  '/verbal-orders/:orderId/cosign',
  hospitalAuthorize('opd', 'edit'),
  verbalOrderCtrl.postCosignVerbalOrderHandler,
);

import * as resultsGatingCtrl from './results-gating/resultsGating.controller';

// Shared results gating endpoint (PART T4.3, T8)
router.get(
  '/results-gating/:encounterId',
  hospitalAuthorize('opd', 'view'),
  resultsGatingCtrl.getResultsGating,
);

import { CreateHandoverSchema, AcknowledgeHandoverSchema } from './handovers/handovers.schemas';
import * as handoverCtrl from './handovers/handovers.controller';

// Shared clinical handovers endpoints (PART T4.4, T8)
router.post(
  '/handovers',
  hospitalAuthorize('opd', 'edit'),
  validate(CreateHandoverSchema),
  handoverCtrl.postCreateHandover,
);

router.post(
  '/handovers/:id/acknowledge',
  hospitalAuthorize('opd', 'edit'),
  validate(AcknowledgeHandoverSchema),
  handoverCtrl.postAcknowledgeHandover,
);

router.get(
  '/handovers/incoming',
  hospitalAuthorize('opd', 'view'),
  handoverCtrl.getIncomingHandovers,
);

router.post(
  '/handovers/escalate',
  hospitalAuthorize('opd', 'edit'),
  handoverCtrl.postEscalateOverdue,
);

// Shared imaging results endpoints (read by doctor, nurse, radiologist, and patient app)
import { ImagingResultsController } from './imaging-results/imagingResults.controller';

const imagingResultsModules = ['opd', 'ipd', 'radiology', 'clinical', 'nursing'];

router.get(
  '/imaging-results/encounters/:encounterId',
  hospitalAuthorize(imagingResultsModules, 'view'),
  ImagingResultsController.getEncounterResults,
);

router.get(
  '/imaging-results/studies/:studyId',
  hospitalAuthorize(imagingResultsModules, 'view'),
  ImagingResultsController.getStudyResult,
);

router.get(
  '/imaging-results/patients/:patientId',
  hospitalAuthorize(imagingResultsModules, 'view'),
  ImagingResultsController.getPatientHistory,
);

export default router;
