import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { logoUpload } from '../../middleware/upload';
import * as ctrl from './settings.controller';

const router = Router();
const guard = [authenticate, requirePasswordChanged, authorize('settings', 'read')];
const writeGuard = [authenticate, requirePasswordChanged, authorize('settings', 'write')];

router.get('/', ...guard, ctrl.getAllSettings);
router.get('/:key', ...guard, ctrl.getOneSetting);
router.put('/:key', ...writeGuard, ctrl.updateSetting);
// "Reset to factory" on the Hospital Defaults card (section 8)
router.post(['/hospital_defaults/reset', '/hospital-defaults/reset'], ...writeGuard, ctrl.resetHospitalDefaults);
router.post('/company/logo', ...writeGuard, logoUpload.single('logo'), ctrl.uploadCompanyLogo);
router.post('/smtp/test', ...writeGuard, ctrl.testSmtp);
router.post('/sms/test', ...writeGuard, ctrl.testSms);
router.post('/whatsapp/test', ...writeGuard, ctrl.testWhatsapp);
router.post('/payment_gateway/test', ...writeGuard, ctrl.testPaymentGateway);
router.post('/abdm/test', ...writeGuard, ctrl.testAbdm);

export default router;
