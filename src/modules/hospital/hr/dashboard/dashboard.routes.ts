import { Router } from 'express';
import { getDashboardSummaryHandler } from './dashboard.controller';

const router = Router();

router.get('/', getDashboardSummaryHandler);
router.get('/summary', getDashboardSummaryHandler);

export default router;
