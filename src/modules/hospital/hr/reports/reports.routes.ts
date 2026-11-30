import { Router } from 'express';
import {
  getHeadcountReportHandler,
  getAttendanceOvertimeReportHandler,
  getLeaveUtilizationReportHandler,
  getStatutorySummaryReportHandler,
} from './reports.controller';

const router = Router();

router.get('/headcount', getHeadcountReportHandler);
router.get('/attendance-overtime', getAttendanceOvertimeReportHandler);
router.get('/leave-utilization', getLeaveUtilizationReportHandler);
router.get('/statutory-summary', getStatutorySummaryReportHandler);

export default router;
