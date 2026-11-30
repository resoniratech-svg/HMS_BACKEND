import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { MasterItemSchema, UpdateMasterItemSchema, MasterStatusSchema } from './masters.schemas';
import { excelMemoryUpload } from '../../middleware/upload';
import { uuidParams } from '../../middleware/uuidParams';
import * as ctrl from './masters.controller';

const router = Router();
uuidParams(router, 'id');
const guard = [authenticate, requirePasswordChanged];
// Excel uploads in memory for import validation
const memUpload = excelMemoryUpload;

// Specific routes before /:type wildcard
router.get('/lookups', ...guard, authorize('masters', 'read'), ctrl.lookups);

router.get('/', ...guard, authorize('masters', 'read'), ctrl.list);
router.post('/', ...guard, authorize('masters', 'write'), validate(MasterItemSchema), ctrl.create);

// Direct item operations by UUID
router.patch('/:id', ...guard, authorize('masters', 'write'), validate(UpdateMasterItemSchema), ctrl.update);
router.patch('/:id/status', ...guard, authorize('masters', 'write'), validate(MasterStatusSchema), ctrl.updateStatus);
router.delete('/:id', ...guard, authorize('masters', 'write'), ctrl.deleteItem);

router.get('/:type', ...guard, authorize('masters', 'read'), ctrl.list);
router.post('/:type', ...guard, authorize('masters', 'write'), validate(MasterItemSchema), ctrl.create);
router.patch('/:type/:id', ...guard, authorize('masters', 'write'), validate(UpdateMasterItemSchema), ctrl.update);
router.patch('/:type/:id/status', ...guard, authorize('masters', 'write'), validate(MasterStatusSchema), ctrl.updateStatus);
router.delete('/:type/:id', ...guard, authorize('masters', 'write'), ctrl.deleteItem);
router.get('/:type/template', ...guard, authorize('masters', 'read'), ctrl.getTemplate);
router.post('/:type/import', ...guard, authorize('masters', 'write'), memUpload.single('file'), ctrl.validateImport);
router.post('/:type/import/confirm', ...guard, authorize('masters', 'write'), ctrl.confirmImport);
router.get('/:type/export', ...guard, authorize('masters', 'read'), ctrl.exportItems);

export default router;

// Mounted at /lookups (section 6): fixed constant lookups, separate from master rows
export const lookupsRouter = Router();
lookupsRouter.get('/', ...guard, authorize('masters', 'read'), ctrl.fixedLookups);
