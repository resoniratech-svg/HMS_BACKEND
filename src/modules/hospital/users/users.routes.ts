import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { branchScope } from '../common/branchScope';
import { validate } from '../../../middleware/validate';
import * as usersController from './users.controller';
import * as schemas from './users.schemas';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.use(authenticate, tenantContext, requireHospitalActive);

// ─── Static / Collection Routes ─────────────────────────────────────────────

router.get(
  '/users/limits',
  hospitalAuthorize('users', 'view'),
  usersController.getUserLimits,
);

router.get(
  '/users/export',
  hospitalAuthorize('users', 'export'),
  usersController.exportUsers,
);

router.get(
  '/users/import/template',
  hospitalAuthorize('users', 'view'),
  usersController.getImportTemplate,
);

router.post(
  '/users/import',
  hospitalAuthorize('users', 'create'),
  upload.single('file'),
  usersController.importUsers,
);

router.post(
  '/users/import/:id/confirm',
  hospitalAuthorize('users', 'create'),
  usersController.confirmImportUsers,
);

router.get(
  '/users',
  hospitalAuthorize('users', 'view'),
  branchScope,
  usersController.listUsers,
);

router.post(
  '/users',
  hospitalAuthorize('users', 'create'),
  branchScope,
  validate(schemas.CreateUserSchema),
  usersController.createUser,
);

// ─── Item-Specific Routes ───────────────────────────────────────────────────

router.get(
  '/users/:id/activity',
  hospitalAuthorize('users', 'view'),
  usersController.getUserActivity,
);

router.post(
  '/users/:id/reset-password',
  hospitalAuthorize('users', 'edit'),
  usersController.resetUserPassword,
);

router.post(
  '/users/:id/unlock',
  hospitalAuthorize('users', 'edit'),
  usersController.unlockUser,
);

router.post(
  '/users/:id/logout-all',
  hospitalAuthorize('users', 'edit'),
  usersController.logoutAllUserSessions,
);

router.post(
  '/users/:id/change-role',
  hospitalAuthorize('users', 'edit'),
  validate(schemas.ChangeUserRoleSchema),
  usersController.changeUserRole,
);

router.patch(
  '/users/:id/status',
  hospitalAuthorize('users', 'edit'),
  validate(schemas.UpdateUserStatusSchema),
  usersController.updateUserStatus,
);

router.put(
  '/users/:id/extra-access',
  hospitalAuthorize('users', 'edit'),
  validate(schemas.AssignExtraAccessSchema),
  usersController.assignExtraAccess,
);

router.get(
  '/users/:id',
  hospitalAuthorize('users', 'view'),
  usersController.getUser,
);

router.patch(
  '/users/:id',
  hospitalAuthorize('users', 'edit'),
  validate(schemas.UpdateUserSchema),
  usersController.updateUser,
);

export default router;
