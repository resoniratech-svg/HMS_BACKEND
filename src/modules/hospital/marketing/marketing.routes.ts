import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { branchScope } from '../common/branchScope';
import { requireModule } from '../common/requireModule';

import partnersRoutes from './partners/partners.routes';
import referralsRoutes from './referrals/referrals.routes';
import myDayRoutes from './my-day/my-day.routes';
import trackingRoutes from './tracking/tracking.routes';
import visitsRoutes from './visits/visits.routes';
import campsRoutes from './camps/camps.routes';
import leadsRoutes from './leads/leads.routes';
import commissionsRoutes from './commissions/commissions.routes';
import corporateRoutes from './corporate/corporate.routes';
import campaignsRoutes from './campaigns/campaigns.routes';
import feedbackRoutes from './feedback/feedback.routes';
import dashboardRoutes from './dashboard/dashboard.routes';
import reportsRoutes from './reports/reports.routes';
import settingsRoutes from './settings/settings.routes';

const router = Router();

// Apply common middleware order (PART T2):
// authenticate -> tenantContext -> requirePasswordChanged -> requireHospitalActive -> requireModule('marketing') -> branchScope
router.use(
  authenticate,
  tenantContext,
  requirePasswordChanged,
  requireHospitalActive,
  requireModule('marketing'),
  branchScope
);

// Mount Phase 2 Submodules
router.use('/partners', partnersRoutes);
router.use('/referrals', referralsRoutes);

// Mount Phase 3 Submodules
router.use('/my-day', myDayRoutes);
router.use('/tracking', trackingRoutes);
router.use('/visits', visitsRoutes);

// Mount Phase 4 Submodules
router.use('/camps', campsRoutes);
router.use('/leads', leadsRoutes);

// Mount Phase 5 Submodules
router.use('/commissions', commissionsRoutes);
router.use('/corporate', corporateRoutes);

// Mount Phase 6 Submodules
router.use('/campaigns', campaignsRoutes);
router.use('/feedback', feedbackRoutes);

// Mount Phase 7 Submodules
router.use('/dashboard', dashboardRoutes);
router.use('/reports', reportsRoutes);
router.use('/settings', settingsRoutes);

export default router;
