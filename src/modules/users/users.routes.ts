import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { uuidParams } from '../../middleware/uuidParams';
import { CreateUserSchema, UpdateUserSchema, UserStatusSchema } from './users.schemas';
import * as ctrl from './users.controller';

const router = Router();
uuidParams(router, 'id');
const guard = [authenticate, requirePasswordChanged];

router.get('/', ...guard, authorize('users', 'read'), ctrl.list);
router.post('/', ...guard, authorize('users', 'write'), validate(CreateUserSchema), ctrl.create);
router.get('/:id', ...guard, authorize('users', 'read'), ctrl.getOne);
router.patch('/:id', ...guard, authorize('users', 'write'), validate(UpdateUserSchema), ctrl.update);
router.post('/:id/reset-password', ...guard, authorize('users', 'write'), ctrl.resetPassword);
router.post('/:id/unlock', ...guard, authorize('users', 'write'), ctrl.unlock);
router.patch('/:id/status', ...guard, authorize('users', 'write'), validate(UserStatusSchema), ctrl.updateStatus);
router.post('/:id/logout-all', ...guard, authorize('users', 'write'), ctrl.logoutAll);

export default router;
