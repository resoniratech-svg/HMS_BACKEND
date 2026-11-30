import { Router } from 'express';
import { validate, validateQuery } from '../../../../middleware/validate';
import { hrAuthorize } from '../common/hrAuthorize';
import * as controller from './attendance.controller';
import * as schemas from './attendance.schemas';

const router = Router();

const deviceWebhookAuth = (req: any, res: any, next: any) => {
  const deviceKey = req.headers['x-device-key'];
  const hospitalId = req.headers['x-hospital-id'] || req.hospitalId;

  if (deviceKey && hospitalId) {
    req.hospitalId = hospitalId;
    req.hospitalUser = { sub: 'system:device', role: 'system' };
    return next();
  }
  return hrAuthorize(['hr_executive', 'payroll_officer'])(req, res, next);
};

// 1. Device Punch Import Webhook / Bulk Import (supports both X-Device-Key webhook and JWT HR auth)
router.post(
  '/device-import',
  deviceWebhookAuth,
  validate(schemas.DevicePunchImportSchema),
  controller.importPunchesHandler,
);

// 2. Process Daily Attendance Aggregation / Reconciliation Job
router.post(
  '/process-daily',
  hrAuthorize(['hr_executive', 'payroll_officer']),
  validate(schemas.ProcessDailyAttendanceSchema),
  controller.processDailyAttendanceHandler,
);

// 3. Request Attendance Regularisation
router.post(
  '/:id/regularise',
  hrAuthorize(['hr_executive']),
  validate(schemas.RegulariseAttendanceSchema),
  controller.requestRegularisationHandler,
);

// 4. Decide Attendance Regularisation (Approve/Reject)
router.post(
  '/:id/regularise/decide',
  hrAuthorize(['hr_executive']),
  validate(schemas.DecideRegularisationSchema),
  controller.decideRegularisationHandler,
);

// 5. Month-End Attendance Lock for Payroll (Flow F8)
router.post(
  '/lock',
  hrAuthorize(['payroll_officer']),
  validate(schemas.LockAttendanceSchema),
  controller.lockAttendanceHandler,
);

// 5b. Month-End Attendance Unlock with Audited Reason
router.post(
  '/unlock',
  hrAuthorize(['payroll_officer']),
  validate(schemas.UnlockAttendanceSchema),
  controller.unlockAttendanceHandler,
);

// 5c. Manual Attendance Marking / Direct Adjustment
router.post(
  '/manual',
  hrAuthorize(['hr_executive', 'payroll_officer']),
  validate(schemas.ManualAttendanceSchema),
  controller.manualAttendanceHandler,
);

// 6. List Attendance Records
router.get(
  '/',
  hrAuthorize(['hr_executive', 'roster_manager', 'payroll_officer']),
  validateQuery(schemas.ListAttendanceQuerySchema),
  controller.listAttendanceHandler,
);

// 7. Get Attendance Monthly Summary for Payroll
router.get(
  '/summary',
  hrAuthorize(['payroll_officer', 'hr_executive']),
  validateQuery(schemas.AttendanceSummaryQuerySchema),
  controller.getAttendanceSummaryHandler,
);

export default router;
