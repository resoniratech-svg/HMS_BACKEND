import { Router } from 'express';
import { PharmacyReportsController } from './reports.controller';

const router = Router();

router.get(['/', '/:reportType'], PharmacyReportsController.generateReport);

export default router;
