import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { validate } from '../../../middleware/validate';
import * as accessController from './access.controller';
import * as schemas from './access.schemas';

const router = Router();

router.use(authenticate, tenantContext, requireHospitalActive);

router.get(
  '/access/grid',
  hospitalAuthorize('access', 'view'),
  accessController.getAccessGrid,
);

router.get(
  '/access/matrix',
  hospitalAuthorize('access', 'view'),
  accessController.getAccessGrid,
);

router.get(
  '/access/history',
  hospitalAuthorize('access', 'view'),
  accessController.getAccessHistory,
);

router.get(
  '/roles',
  hospitalAuthorize('access', 'view'),
  accessController.listRoles,
);

router.post(
  '/roles',
  hospitalAuthorize('access', 'create'),
  validate(schemas.CreateCustomRoleSchema),
  accessController.createCustomRole,
);

router.post(
  '/roles/custom',
  hospitalAuthorize('access', 'create'),
  validate(schemas.CreateCustomRoleSchema),
  accessController.createCustomRole,
);

router.get(
  '/roles/preview-sidebar',
  hospitalAuthorize('access', 'view'),
  accessController.previewSidebar,
);

router.get(
  '/roles/:id/compare-default',
  hospitalAuthorize('access', 'view'),
  accessController.compareRole,
);

router.get(
  '/roles/:id/preview-sidebar',
  hospitalAuthorize('access', 'view'),
  accessController.previewSidebar,
);

router.post(
  '/roles/:id/reset',
  hospitalAuthorize('access', 'edit'),
  accessController.resetRole,
);

router.post(
  '/roles/:id/reset-default',
  hospitalAuthorize('access', 'edit'),
  accessController.resetRole,
);

router.put(
  '/roles/:id/permissions',
  hospitalAuthorize('access', 'edit'),
  validate(schemas.UpdateRolePermissionsSchema),
  accessController.updateRolePermissions,
);

router.get(
  '/roles/:id',
  hospitalAuthorize('access', 'view'),
  accessController.getRole,
);

router.patch(
  '/roles/:id',
  hospitalAuthorize('access', 'edit'),
  validate(schemas.UpdateRoleSchema),
  accessController.updateRole,
);

export default router;
