import { Router } from 'express';
import { authenticate } from '../../../../middleware/authenticate';
import { tenantContext } from '../../common/tenantContext';
import { requireHospitalActive } from '../../common/requireHospitalActive';
import { branchScope } from '../../common/branchScope';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { validate } from '../../../../middleware/validate';
import { uuidParams } from '../../../../middleware/uuidParams';
import * as controller from './patients.controller';
import {
  FullRegistrationSchema,
  DuplicateCheckSchema,
  UnknownPatientSchema,
  NewbornRegistrationSchema,
  MergePatientsSchema,
  AddDocumentSchema,
} from './patients.schemas';

const router = Router();
uuidParams(router, 'id');

// Global middleware for reception patient routes
router.use(authenticate, tenantContext, requireHospitalActive, branchScope);

// Search & duplicate check
router.get(
  '/search',
  hospitalAuthorize('registration', 'view'),
  controller.searchPatients,
);

router.post(
  '/duplicate-check',
  hospitalAuthorize('registration', 'view'),
  validate(DuplicateCheckSchema),
  controller.checkDuplicate,
);

// Search referral partners / employees / patients
router.get(
  '/referral-sources',
  hospitalAuthorize(['registration', 'marketing'], 'view'),
  controller.searchReferralSources,
);

// Register patient (Quick or Full)
router.post(
  '/',
  hospitalAuthorize('registration', 'create'),
  validate(FullRegistrationSchema),
  controller.register,
);

// Unknown emergency patient
router.post(
  '/unknown',
  hospitalAuthorize('registration', 'create'),
  validate(UnknownPatientSchema),
  controller.registerUnknown,
);

// Newborn patient
router.post(
  '/newborn',
  hospitalAuthorize('registration', 'create'),
  validate(NewbornRegistrationSchema),
  controller.registerNewborn,
);

// Merge duplicate patient records (Rule 15)
router.post(
  '/merge',
  hospitalAuthorize('registration', 'edit'),
  validate(MergePatientsSchema),
  controller.merge,
);

// Read / update single patient
router.get(
  '/:id',
  hospitalAuthorize('registration', 'view'),
  controller.getPatient,
);

router.patch(
  '/:id',
  hospitalAuthorize('registration', 'edit'),
  controller.updatePatient,
);

// Patient summary (receptionist non-clinical view)
router.get(
  '/:id/summary',
  hospitalAuthorize('registration', 'view'),
  controller.getSummary,
);

// Patient card print data
router.get(
  '/:id/card',
  hospitalAuthorize('registration', 'view'),
  controller.getCard,
);

// Add document to patient
router.post(
  '/:id/documents',
  hospitalAuthorize('registration', 'create'),
  validate(AddDocumentSchema),
  controller.addDocument,
);

export default router;
