import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { validate } from '../../../middleware/validate';
import * as auditController from './audit.controller';
import * as schemas from './audit.schemas';

const router = Router();

router.use(authenticate, tenantContext, requireHospitalActive);

router.get(
  '/audit/export',
  hospitalAuthorize('audit', 'export'),
  auditController.exportAuditLogs,
);

router.get(
  '/audit',
  hospitalAuthorize('audit', 'view'),
  auditController.getAuditLogs,
);

router.get(
  '/audit/:id',
  hospitalAuthorize('audit', 'view'),
  auditController.getAuditLog,
);

export default router;
