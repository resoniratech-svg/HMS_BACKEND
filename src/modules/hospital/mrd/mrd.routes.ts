import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { branchScope } from '../common/branchScope';
import { validate } from '../../../middleware/validate';
import * as mrdController from './mrd.controller';
import * as schemas from './mrd.schemas';

const router = Router();

router.use(authenticate, tenantContext, requireHospitalActive);

// Statutory registers export
router.get(
  '/mrd/registers/:kind/export',
  hospitalAuthorize('medical_records', 'export'),
  mrdController.exportRegister,
);

// Certificates
router.post(
  '/mrd/certificates',
  hospitalAuthorize('medical_records', 'create'),
  validate(schemas.IssueCertificateSchema),
  mrdController.issueCertificate,
);

router.get(
  '/mrd/certificates/:id/print',
  hospitalAuthorize('medical_records', 'print'),
  mrdController.printCertificate,
);

// Record copy requests
router.post(
  '/mrd/requests',
  hospitalAuthorize('medical_records', 'create'),
  validate(schemas.RecordRequestSchema),
  mrdController.createRecordRequest,
);

router.post(
  '/mrd/requests/:id/release',
  hospitalAuthorize('medical_records', 'approve'),
  validate(schemas.ReleaseRecordSchema),
  mrdController.releaseRecord,
);

// Core MRD file entries
router.get(
  '/mrd',
  hospitalAuthorize('medical_records', 'view'),
  branchScope,
  mrdController.listMrd,
);

router.post(
  '/mrd',
  hospitalAuthorize('medical_records', 'create'),
  branchScope,
  validate(schemas.CreateMrdEntrySchema),
  mrdController.createMrd,
);

router.get(
  '/mrd/:id',
  hospitalAuthorize('medical_records', 'view'),
  mrdController.getMrd,
);

router.patch(
  '/mrd/:id',
  hospitalAuthorize('medical_records', 'edit'),
  validate(schemas.UpdateMrdEntrySchema),
  mrdController.updateMrd,
);

router.post(
  '/mrd/:id/open',
  hospitalAuthorize('medical_records', 'view'),
  validate(schemas.OpenRestrictedMrdSchema),
  mrdController.openRestrictedMrd,
);

router.post(
  '/mrd/:id/complete',
  hospitalAuthorize('medical_records', 'edit'),
  mrdController.completeMrd,
);

router.post(
  '/mrd/:id/deficiency',
  hospitalAuthorize('medical_records', 'edit'),
  validate(schemas.CreateDeficiencySchema),
  mrdController.createDeficiency,
);

router.post(
  '/mrd/:id/upload',
  hospitalAuthorize('medical_records', 'edit'),
  validate(schemas.UploadMrdDocumentSchema),
  mrdController.uploadDocument,
);

export default router;
