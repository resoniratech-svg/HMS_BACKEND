import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import * as ctrl from './role-templates.controller';

const router = Router();
const guard = [authenticate, requirePasswordChanged];

router.get('/', ...guard, authorize('templates', 'read'), ctrl.listRoleTemplates);
router.get('/tree', ...guard, authorize('templates', 'read'), ctrl.listRoleTemplates);
router.get('/:roleCode', ...guard, authorize('templates', 'read'), ctrl.getRoleTemplate);
router.patch('/:roleCode', ...guard, authorize('templates', 'write'), ctrl.updateRoleTemplate);

export default router;
