import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { logoUpload } from '../../middleware/upload';
import { uuidParams } from '../../middleware/uuidParams';
import {
  CreateHospitalSchema, UpdateHospitalSchema, ChangePlanSchema,
  UpdateModulesSchema, ChangeStatusSchema, AddAdminSchema, AdminStatusSchema,
  UpdateHospitalConfigSchema, CheckEntitlementSchema,
} from './hospitals.schemas';
import * as ctrl from './hospitals.controller';

const router = Router();
uuidParams(router, 'id', 'userId');
const guard = [authenticate, requirePasswordChanged];

// Order matters: specific routes before /:id
router.get('/export', ...guard, authorize('hospitals', 'read'), ctrl.exportHospitals);
router.get('/check-subdomain', ...guard, authorize('hospitals', 'read'), ctrl.checkSubdomain);
// Section 5a: suggested plan, modules and config for a hospital type (create form)
router.get('/type-defaults', ...guard, authorize('hospitals', 'read'), ctrl.getTypeDefaults);

router.get('/', ...guard, authorize('hospitals', 'read'), ctrl.listHospitals);
router.post('/', ...guard, authorize('hospitals', 'write'), validate(CreateHospitalSchema), ctrl.createHospital);

router.get('/:id', ...guard, authorize('hospitals', 'read'), ctrl.getHospital);
router.patch('/:id', ...guard, authorize('hospitals', 'write'), validate(UpdateHospitalSchema), ctrl.updateHospital);
router.post('/:id/logo', ...guard, authorize('hospitals', 'write'), logoUpload.single('logo'), ctrl.uploadLogo);
router.patch('/:id/plan', ...guard, authorize('hospitals', 'write'), validate(ChangePlanSchema), ctrl.changePlan);
router.patch('/:id/modules', ...guard, authorize('hospitals', 'write'), validate(UpdateModulesSchema), ctrl.updateModules);
router.patch('/:id/status', ...guard, authorize('hospitals', 'write'), validate(ChangeStatusSchema), ctrl.changeStatus);

router.get('/:id/config', ...guard, authorize('hospitals', 'read'), ctrl.getConfig);
router.put('/:id/config', ...guard, authorize('hospitals', 'write'), validate(UpdateHospitalConfigSchema), ctrl.updateConfig);
router.patch('/:id/config', ...guard, authorize('hospitals', 'write'), validate(UpdateHospitalConfigSchema), ctrl.updateConfig);
router.get('/:id/roles', ...guard, authorize('hospitals', 'read'), ctrl.getRoles);
router.get('/:id/usage', ...guard, authorize('hospitals', 'read'), ctrl.getUsage);
router.get('/:id/onboarding', ...guard, authorize('hospitals', 'read'), ctrl.getOnboarding);
router.get('/:id/entitlements', ...guard, authorize('hospitals', 'read'), ctrl.getEntitlements);
router.post('/:id/entitlements/check', ...guard, authorize('hospitals', 'read'), validate(CheckEntitlementSchema), ctrl.checkEntitlement);

router.get('/:id/admins', ...guard, authorize('hospitals', 'read'), ctrl.getHospitalAdmins);
router.post('/:id/admins', ...guard, authorize('hospitals', 'write'), validate(AddAdminSchema), ctrl.addHospitalAdmin);
router.patch('/:id/admins/:userId/status', ...guard, authorize('hospitals', 'write'), validate(AdminStatusSchema), ctrl.setAdminStatus);
router.post('/:id/admins/:userId/resend-login', ...guard, authorize('hospitals', 'write'), ctrl.resendAdminLogin);

export default router;
