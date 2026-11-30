import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { getDashboardController } from './dashboard.controller';

const router = Router();
router.get('/', authenticate, requirePasswordChanged, authorize('dashboard', 'read'), getDashboardController);
export default router;
