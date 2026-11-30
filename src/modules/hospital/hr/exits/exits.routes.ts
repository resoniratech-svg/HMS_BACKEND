import { Router } from 'express';
import { validate, validateQuery } from '../../../../middleware/validate';
import { hrAuthorize } from '../common/hrAuthorize';
import * as controller from './exits.controller';
import * as schemas from './exits.schemas';

const router = Router();

// 0. List Exits / Separations
router.get(
  '/',
  hrAuthorize(['hr_executive']),
  validateQuery(schemas.QueryExitsSchema),
  controller.listExitsHandler,
);

// 1. Initiate Resignation / Exit (supports both /initiate and /resign)
router.post(
  '/initiate',
  hrAuthorize(['hr_executive']),
  validate(schemas.InitiateExitSchema),
  controller.initiateExitHandler,
);
router.post(
  '/resign',
  hrAuthorize(['hr_executive']),
  validate(schemas.InitiateExitSchema),
  controller.initiateExitHandler,
);

// 2. Check Open Responsibilities (Safety Guard Rule G10)
router.get(
  '/:id/responsibilities',
  hrAuthorize(['hr_executive']),
  controller.checkResponsibilitiesHandler,
);

// 3. Update Exit Checklist Item (supports both /checklist and /clearance)
router.post(
  '/:id/checklist',
  hrAuthorize(['hr_executive']),
  validate(schemas.UpdateChecklistSchema),
  controller.updateChecklistHandler,
);
router.put(
  '/:id/clearance',
  hrAuthorize(['hr_executive']),
  validate(schemas.UpdateChecklistSchema),
  controller.updateChecklistHandler,
);

// 4. Calculate Full & Final (F&F) Settlement
router.post(
  '/:id/settlement',
  hrAuthorize(['hr_executive']),
  validate(schemas.CalculateSettlementSchema),
  controller.calculateSettlementHandler,
);

// 5. Settle and Handover to Accounts (supports both /settle-handover and /settle)
router.post(
  '/:id/settle-handover',
  hrAuthorize(['hr_executive']),
  validate(schemas.SettleAndHandoverSchema),
  controller.settleAndHandoverHandler,
);
router.post(
  '/:id/settle',
  hrAuthorize(['hr_executive']),
  validate(schemas.SettleAndHandoverSchema),
  controller.settleAndHandoverHandler,
);

// 6. Run Automated Exit Deactivations Job
router.post(
  '/process-deactivations',
  hrAuthorize(['hr_executive']),
  controller.processDeactivationsHandler,
);

// 7. Download Experience & Relieving Certificate PDF
router.get(
  '/:id/experience-letter',
  hrAuthorize(['hr_executive']),
  controller.getExperienceLetterPdfHandler,
);

// 8. Download Official Relieving Order PDF
router.get(
  '/:id/relieving-letter',
  hrAuthorize(['hr_executive']),
  controller.getRelievingLetterPdfHandler,
);

// 8b. Download Letters by type (OpenAPI /letters/:letterType)
router.get(
  '/:id/letters/:letterType',
  hrAuthorize(['hr_executive']),
  controller.getExitLetterHandler,
);

// 9. Get Exit Details by Employee ID
router.get(
  '/:id',
  hrAuthorize(['hr_executive']),
  controller.getExitDetailsHandler,
);

export default router;
