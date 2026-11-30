import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { branchScope } from '../common/branchScope';
import { validate } from '../../../middleware/validate';
import * as inspectionsController from './inspections.controller';
import * as schemas from './inspections.schemas';

const router = Router();

router.use(authenticate, tenantContext, requireHospitalActive);

router.get(
  '/compliance/export',
  hospitalAuthorize('inspections', 'export'),
  inspectionsController.exportCompliance,
);

router.get(
  ['/compliance', '/compliance/licenses'],
  hospitalAuthorize('inspections', 'view'),
  branchScope,
  inspectionsController.listCompliance,
);

router.post(
  '/compliance',
  hospitalAuthorize('inspections', 'create'),
  branchScope,
  validate(schemas.CreateComplianceRecordSchema),
  inspectionsController.createCompliance,
);

router.get(
  '/compliance/:id/print',
  hospitalAuthorize('inspections', 'print'),
  inspectionsController.printCompliance,
);

router.get(
  '/compliance/:id',
  hospitalAuthorize('inspections', 'view'),
  inspectionsController.getCompliance,
);

router.patch(
  '/compliance/:id',
  hospitalAuthorize('inspections', 'edit'),
  validate(schemas.UpdateComplianceRecordSchema),
  inspectionsController.updateCompliance,
);

router.post(
  '/compliance/:id/attachments',
  hospitalAuthorize('inspections', 'edit'),
  validate(schemas.AddAttachmentSchema),
  inspectionsController.addAttachment,
);

router.post(
  '/compliance/:id/actions',
  hospitalAuthorize('inspections', 'create'),
  validate(schemas.CreateActionItemSchema),
  inspectionsController.createActionItem,
);

router.post(
  '/compliance/:id/close',
  hospitalAuthorize('inspections', 'approve'),
  validate(schemas.CloseComplianceRecordSchema),
  inspectionsController.closeCompliance,
);

export default router;
