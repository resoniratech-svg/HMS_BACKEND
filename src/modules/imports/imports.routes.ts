import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { excelUpload } from '../../middleware/upload';
import { uuidParams } from '../../middleware/uuidParams';
import { CreateImportSchema } from './imports.schemas';
import * as ctrl from './imports.controller';

// Support → Data Import (spec 10.3); permissions follow the Support module
const router = Router();
uuidParams(router, 'id');
const guard = [authenticate, requirePasswordChanged];

router.get('/', ...guard, authorize('support', 'read'), ctrl.listImports);
router.get('/template/:type', ...guard, authorize('support', 'read'), ctrl.downloadTemplate);
router.get('/templates/:type', ...guard, authorize('support', 'read'), ctrl.downloadTemplate);
router.post('/', ...guard, authorize('support', 'write'), excelUpload.single('file'), validate(CreateImportSchema), ctrl.uploadImport);
router.post('/:id/confirm', ...guard, authorize('support', 'write'), ctrl.confirmImport);
router.post('/:id/cancel', ...guard, authorize('support', 'write'), ctrl.cancelImport);
router.get('/:id/errors', ...guard, authorize('support', 'read'), ctrl.downloadErrors);

export default router;
