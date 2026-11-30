import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../../../middleware/authenticate';
import { tenantContext } from '../../common/tenantContext';
import { requireHospitalActive } from '../../common/requireHospitalActive';
import * as controller from './selfService.controller';

const router = Router();

// Self-service middleware stack (available to all active authenticated staff)
router.use(
  authenticate,
  tenantContext,
  requirePasswordChanged,
  requireHospitalActive,
);

// Profile
router.get('/profile', controller.getProfileHandler);

// Roster
router.get('/roster', controller.getRosterHandler);
router.get('/roster/swaps', controller.getMyShiftSwapsHandler);
router.get('/roster-swaps', controller.getMyShiftSwapsHandler);
router.post('/roster/swaps', controller.requestSwapHandler);
router.post('/roster/swap-request', controller.requestSwapHandler);
router.post('/roster-swap', controller.requestSwapHandler);

// Leave
router.get('/leave/balances', controller.getLeaveBalancesHandler);
router.get('/leave/requests', controller.getLeaveRequestsHandler);
router.post('/leave/apply', controller.applyLeaveHandler);

// Attendance
router.get('/attendance', controller.getAttendanceHandler);
router.post('/attendance/punch', controller.recordPunchHandler);
router.post('/attendance/regularise', controller.requestRegularisationHandler);

// Payslips
router.get('/payslips', controller.getPayslipsHandler);
router.get('/payslips/:id/pdf', controller.downloadPayslipPdfHandler);

// Resignation & Separation
router.get('/resignation', controller.getMyResignationHandler);
router.post('/resignation', controller.applyMyResignationHandler);

// Letters & Certificates
router.get('/letters/experience', controller.downloadMyExperienceLetterHandler);
router.get('/letters/relieving', controller.downloadMyRelievingLetterHandler);
router.get('/letters/appointment', controller.downloadMyAppointmentLetterHandler);

export default router;
