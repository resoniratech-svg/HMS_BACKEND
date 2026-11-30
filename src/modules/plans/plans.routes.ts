import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { canAccess } from '../../config/permissions';
import { validate } from '../../middleware/validate';
import { uuidParams } from '../../middleware/uuidParams';
import { CreatePlanSchema, UpdatePlanSchema, PlanStatusSchema } from './plans.schemas';
import * as ctrl from './plans.controller';

const router = Router();
uuidParams(router, 'id');
const guard = [authenticate, requirePasswordChanged];

router.get('/', ...guard, authorize('plans', 'read'), ctrl.listPlans);
router.post('/', ...guard, authorize('plans', 'write'), validate(CreatePlanSchema), ctrl.createPlan);
router.get('/:id', ...guard, authorize('plans', 'read'), ctrl.getPlan);
router.patch('/:id', ...guard, authorize('plans', 'write'), validate(UpdatePlanSchema), ctrl.updatePlan);
router.post('/:id/duplicate', ...guard, authorize('plans', 'write'), ctrl.duplicatePlan);
router.patch('/:id/status', ...guard, authorize('plans', 'write'), validate(PlanStatusSchema), ctrl.updatePlanStatus);

// GET /modules — module catalogue for the plan and hospital toggles (spec 6.1).
// Readable by anyone who can view plans or hospitals, since both screens render the toggles.
export const modulesRouter = Router();
modulesRouter.get('/', ...guard, (req, res, next) => {
  const role = req.user?.role ?? '';
  if (canAccess(role, 'plans', 'read') || canAccess(role, 'hospitals', 'read')) { next(); return; }
  res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'You do not have permission to perform this action' });
}, ctrl.getModuleCatalogue);

export default router;
