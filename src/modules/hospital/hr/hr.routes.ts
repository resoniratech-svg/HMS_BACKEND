import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { branchScope } from '../common/branchScope';

import employeesRoutes from './employees/employees.routes';
import credentialsRoutes from './credentials/credentials.routes';
import trainingsRoutes from './trainings/trainings.routes';
import rosterRoutes from './roster/roster.routes';
import oncallRoutes from './oncall/oncall.routes';
import leaveRoutes from './leave/leave.routes';
import attendanceRoutes from './attendance/attendance.routes';
import payrollRoutes from './payroll/payroll.routes';
import hiringRoutes from './hiring/hiring.routes';
import exitsRoutes from './exits/exits.routes';
import dashboardRoutes from './dashboard/dashboard.routes';
import reportsRoutes from './reports/reports.routes';
import settingsRoutes from './settings/settings.routes';
import selfServiceRoutes from './self-service/selfService.routes';

const router = Router();

// Apply common hospital authentication and tenant scoping
router.use(
  authenticate,
  tenantContext,
  requirePasswordChanged,
  requireHospitalActive,
  branchScope,
);

// Mount HR sub-modules
router.use('/employees', employeesRoutes);
router.use('/credentials', credentialsRoutes);
router.use('/trainings', trainingsRoutes);
router.use('/roster', rosterRoutes);
router.use('/oncall', oncallRoutes);
router.use('/leave', leaveRoutes);
router.use('/attendance', attendanceRoutes);
router.use('/payroll', payrollRoutes);
router.use('/hiring', hiringRoutes);
router.use('/exits', exitsRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/reports', reportsRoutes);
router.use('/settings', settingsRoutes);
router.use('/self-service', selfServiceRoutes);

export default router;
