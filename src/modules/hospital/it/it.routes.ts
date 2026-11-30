import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { branchScope } from '../common/branchScope';
import { itAuthorize } from './common/itAuthorize';

import devicesRoutes from './devices/devices.routes';
import mappingRoutes from './mapping/mapping.routes';
import accessRouter, { usersAccessRouter, securityWatchRouter } from './access/access.routes';
import integrationsRoutes from './integrations/integrations.routes';
import ticketsRoutes from './tickets/tickets.routes';
import downtimeRoutes from './downtime/downtime.routes';
import handoverRoutes from './handover/handover.routes';
import dashboardRoutes from './dashboard/dashboard.routes';
import { getUpdates } from './dashboard/dashboard.controller';
import reportsRoutes from './reports/reports.routes';
import settingsRoutes from './settings/settings.routes';

const router = Router();

// Apply common hospital authentication, active hospital guard, and tenant scoping
router.use(
  authenticate,
  tenantContext,
  requirePasswordChanged,
  requireHospitalActive,
  itAuthorize(),
  branchScope,
);

// Mount IT Sub-Modules
// Phase 7: Dashboard & Polling
router.use('/dashboard', dashboardRoutes);
router.get('/updates', getUpdates);

// Phase 2: Devices & Mapping
router.use('/devices', devicesRoutes);
router.use('/mapping', mappingRoutes);

// Phase 3: User Access Support & Security Watch
router.use('/users', usersAccessRouter);
router.use('/security-watch', securityWatchRouter);
router.use('/access', accessRouter);

// Phase 4: Integration Health, Telemetry & Interface Keys
router.use('/integrations', integrationsRoutes);

// Phase 5: IT Tickets & Helpdesk Queue
router.use('/tickets', ticketsRoutes);

// Phase 6: Downtime Management & Shift Handover
router.use('/downtime', downtimeRoutes);
router.use('/handover', handoverRoutes);

// Phase 7: Reports & Settings
router.use('/reports', reportsRoutes);
router.use('/settings', settingsRoutes);

export default router;
