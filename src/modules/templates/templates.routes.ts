import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { uuidParams } from '../../middleware/uuidParams';
import { CreateTemplateSchema, UpdateTemplateSchema, TemplateStatusSchema } from './templates.schemas';
import * as ctrl from './templates.controller';

const router = Router();
uuidParams(router, 'id');
const guard = [authenticate, requirePasswordChanged];

router.get('/', ...guard, authorize('templates', 'read'), ctrl.list);
router.post('/', ...guard, authorize('templates', 'write'), validate(CreateTemplateSchema), ctrl.create);
router.get('/:id', ...guard, authorize('templates', 'read'), ctrl.getOne);
router.patch('/:id', ...guard, authorize('templates', 'write'), validate(UpdateTemplateSchema), ctrl.update);
router.post('/:id/preview', ...guard, authorize('templates', 'read'), ctrl.preview);
router.post('/:id/test', ...guard, authorize('templates', 'write'), ctrl.test);
router.post('/:id/duplicate', ...guard, authorize('templates', 'write'), ctrl.duplicate);
router.patch('/:id/status', ...guard, authorize('templates', 'write'), validate(TemplateStatusSchema), ctrl.updateStatus);

export default router;
