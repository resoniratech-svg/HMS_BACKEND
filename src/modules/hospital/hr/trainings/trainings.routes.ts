import { Router } from 'express';
import { validateQuery } from '../../../../middleware/validate';
import { hrAuthorize } from '../common/hrAuthorize';
import * as controller from '../credentials/credentials.controller';
import * as schemas from '../credentials/credentials.schemas';

const router = Router();

// Hospital-wide mandatory trainings due / overdue tracker
router.get(
  '/due',
  hrAuthorize(['hr_executive', 'roster_manager']),
  validateQuery(schemas.TrainingsDueQuerySchema),
  controller.listDueTrainingsHandler,
);

export default router;
