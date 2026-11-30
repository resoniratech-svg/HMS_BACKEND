import { Router } from 'express';
import { PharmacyDashboardController } from './dashboard.controller';

const router = Router();

router.get(['/', '/metrics'], PharmacyDashboardController.getMetrics);

export default router;
