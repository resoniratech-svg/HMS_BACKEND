import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { uuidParams } from '../../middleware/uuidParams';
import { RejectPasswordRequestSchema } from './password-requests.schemas';
import * as ctrl from './password-requests.controller';

// Hospital admin forgot-password requests — super admin only
const router = Router();
uuidParams(router, 'id');
const guard = [authenticate, requirePasswordChanged];

router.get('/', ...guard, authorize('passwordRequests', 'read'), ctrl.list);
router.get('/:id', ...guard, authorize('passwordRequests', 'read'), ctrl.getOne);
router.post('/:id/approve', ...guard, authorize('passwordRequests', 'write'), ctrl.approve);
router.post('/:id/reject', ...guard, authorize('passwordRequests', 'write'), validate(RejectPasswordRequestSchema), ctrl.reject);

export default router;
