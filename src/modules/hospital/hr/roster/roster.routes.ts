import { Router } from 'express';
import { validate, validateQuery } from '../../../../middleware/validate';
import { hrAuthorize } from '../common/hrAuthorize';
import * as controller from './roster.controller';
import * as schemas from './roster.schemas';

const router = Router();

// 1. List / Query roster shifts
router.get(
  '/',
  hrAuthorize(['roster_manager', 'hr_executive']),
  validateQuery(schemas.ListRosterQuerySchema),
  controller.listRosterHandler,
);

// 2. Validate proposed shift against 11-rule engine
router.post(
  '/check',
  hrAuthorize(['roster_manager', 'hr_executive']),
  validate(schemas.ValidateRosterSchema),
  controller.validateShiftHandler,
);

// 3. Suggest eligible candidates for uncovered gap
router.post(
  '/suggest',
  hrAuthorize(['roster_manager']),
  validate(schemas.SuggestCandidateSchema),
  controller.suggestCandidatesHandler,
);

// 4. Batch create shifts
router.post(
  '/batch',
  hrAuthorize(['roster_manager']),
  validate(schemas.BatchCreateRosterSchema),
  controller.batchCreateShiftsHandler,
);

// 4b. Replicate / copy shifts from prior period
router.post(
  '/replicate',
  hrAuthorize(['roster_manager']),
  validate(schemas.ReplicateRosterSchema),
  controller.replicateRosterHandler,
);

// 5. Publish draft shifts
router.post(
  '/publish',
  hrAuthorize(['roster_manager']),
  validate(schemas.PublishRosterSchema),
  controller.publishRosterHandler,
);

// 6. Request shift swap
router.post(
  '/swaps',
  hrAuthorize(['roster_manager', 'hr_executive']),
  validate(schemas.RequestSwapSchema),
  controller.requestSwapHandler,
);

// 7. Decide shift swap
router.post(
  '/swaps/:approvalId/decide',
  hrAuthorize(['roster_manager']),
  validate(schemas.DecideSwapSchema),
  controller.decideSwapHandler,
);

// 8. Coverage view
router.get(
  '/coverage',
  hrAuthorize(['roster_manager', 'hr_executive']),
  validateQuery(schemas.CoverageQuerySchema),
  controller.getCoverageHandler,
);

// 9. Live staff on duty now
router.get(
  '/on-duty-now',
  hrAuthorize(['roster_manager', 'hr_executive']),
  controller.getOnDutyNowHandler,
);

// 10. Single shift creation
router.post(
  '/',
  hrAuthorize(['roster_manager']),
  validate(schemas.CreateRosterShiftSchema),
  controller.createShiftHandler,
);

// 11. Update shift
router.put(
  '/:id',
  hrAuthorize(['roster_manager']),
  validate(schemas.UpdateRosterShiftSchema),
  controller.updateShiftHandler,
);

// 12. Delete / cancel shift
router.delete(
  '/:id',
  hrAuthorize(['roster_manager']),
  controller.deleteShiftHandler,
);

// 13. Mark absent with alert
router.post(
  '/:id/absent',
  hrAuthorize(['roster_manager', 'hr_executive']),
  validate(schemas.MarkAbsentSchema),
  controller.markAbsentHandler,
);

// 14. Assign replacement
router.post(
  '/:id/replace',
  hrAuthorize(['roster_manager']),
  validate(schemas.ReplaceShiftSchema),
  controller.replaceShiftHandler,
);

export default router;
