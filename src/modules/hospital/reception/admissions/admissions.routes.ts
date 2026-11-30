import { Router } from 'express';
import { authenticate } from '../../../../middleware/authenticate';
import { tenantContext } from '../../common/tenantContext';
import { requireHospitalActive } from '../../common/requireHospitalActive';
import { branchScope } from '../../common/branchScope';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import {
  getLiveBedBoardController,
  admitPatientController,
  reserveBedController,
  cancelBedReservationController,
  receiveBedController,
  transferBedController,
  getDischargeChecklistController,
  releaseBedAndDischargeController,
  bedActionController,
  getAdmissionPrintDataController,
  getAdmissionPdfController,
  getAdmissionHtmlController,
  getDischargePrintDataController,
  getDischargePdfController,
} from './admissions.controller';

const router = Router();

router.use(authenticate);
router.use(tenantContext);
router.use(requireHospitalActive);
router.use(branchScope);

// Bed Board & Reservations
router.get('/bed-board', hospitalAuthorize('registration', 'view'), getLiveBedBoardController);
router.post('/reserve', hospitalAuthorize('registration', 'create'), reserveBedController);
router.post('/cancel-reservation', hospitalAuthorize('registration', 'edit'), cancelBedReservationController);
router.post('/receive', hospitalAuthorize('registration', 'edit'), receiveBedController);

// Admissions & Bed Actions
router.post('/admit', hospitalAuthorize('registration', 'create'), admitPatientController);
router.post('/transfer', hospitalAuthorize('registration', 'edit'), transferBedController);
router.post('/beds/:bedId/action', hospitalAuthorize('registration', 'edit'), bedActionController);

// Discharge Desk & Bed Release (Rules 8 & 9)
router.get('/discharge-checklist/:encounterId', hospitalAuthorize('registration', 'view'), getDischargeChecklistController);
router.post('/release-bed', hospitalAuthorize('registration', 'edit'), releaseBedAndDischargeController);

// Printing (Passes, Forms, Gate Passes)
router.get('/admissions/:encounterId/print', hospitalAuthorize('registration', 'print'), getAdmissionPrintDataController);
router.get('/admissions/:encounterId/print/pdf', hospitalAuthorize('registration', 'print'), getAdmissionPdfController);
router.get('/:encounterId/print', hospitalAuthorize('registration', 'print'), getAdmissionPrintDataController);
router.get('/:encounterId/print/pdf', hospitalAuthorize('registration', 'print'), getAdmissionPdfController);

router.get('/:encounterId/admission-form', hospitalAuthorize('registration', 'print'), getAdmissionPrintDataController);
router.get('/:encounterId/admission-form/pdf', hospitalAuthorize('registration', 'print'), getAdmissionPdfController);
router.get('/:encounterId/admission-form/html', hospitalAuthorize('registration', 'print'), getAdmissionHtmlController);

router.get('/admissions/:encounterId/admission-form', hospitalAuthorize('registration', 'print'), getAdmissionPrintDataController);
router.get('/admissions/:encounterId/admission-form/pdf', hospitalAuthorize('registration', 'print'), getAdmissionPdfController);
router.get('/admissions/:encounterId/admission-form/html', hospitalAuthorize('registration', 'print'), getAdmissionHtmlController);

router.get('/discharges/:encounterId/print', hospitalAuthorize('registration', 'print'), getDischargePrintDataController);
router.get('/discharges/:encounterId/gate-pass', hospitalAuthorize('registration', 'print'), getDischargePrintDataController);
router.get('/discharges/:encounterId/gate-pass/pdf', hospitalAuthorize('registration', 'print'), getDischargePdfController);

export default router;
