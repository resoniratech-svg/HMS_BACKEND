import { Router } from 'express';
import * as dashboardController from './dashboard.controller';

const router = Router();

// GET /api/v1/hospital/it/dashboard - aggregated metrics cards
router.get('/', dashboardController.getDashboard);

// GET /api/v1/hospital/it/dashboard/updates (or /api/v1/hospital/it/updates)
router.get('/updates', dashboardController.getUpdates);

export default router;
