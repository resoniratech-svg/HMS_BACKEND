import { Router } from 'express';
import { validate, validateQuery } from '../../../../middleware/validate';
import { hrAuthorize } from '../common/hrAuthorize';
import * as controller from './credentials.controller';
import * as schemas from './credentials.schemas';

const router = Router();

// Hospital-wide credential registry & compliance tracking
router.get(
  '/',
  hrAuthorize(['hr_executive']),
  validateQuery(schemas.ListCredentialsQuerySchema),
  controller.listCredentialsHandler,
);

// Verify credential directly by employeeId (with body.credentialId)
router.post(
  '/:employeeId/verify',
  hrAuthorize(['hr_executive']),
  controller.verifyCredentialHandler,
);

export default router;
