import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext, requireModOnDuty } from '../middleware/modShiftContext';
import {
  listRounds,
  getRoundDetails,
  startRound,
  recordCheckpoint,
  createRoundIssueTask,
  completeRound,
} from './rounds.controller';

const router = Router();

// GET /api/v1/hospital/mod/rounds - List physical rounds
router.get(
  '/',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  listRounds,
);

// POST /api/v1/hospital/mod/rounds (and /start) - Start a physical round
router.post(
  '/',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  startRound,
);
router.post(
  '/start',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  startRound,
);

// GET /api/v1/hospital/mod/rounds/:roundId - Get round details
router.get(
  '/:roundId',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  getRoundDetails,
);

// POST /api/v1/hospital/mod/rounds/:roundId/checkpoint - Record checkpoint observation
router.post(
  '/:roundId/checkpoint',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  recordCheckpoint,
);
router.post(
  '/:roundId/area',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  recordCheckpoint,
);

// POST /api/v1/hospital/mod/rounds/:roundId/issue-task - Create urgent task from round issue
router.post(
  '/:roundId/issue-task',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  createRoundIssueTask,
);

// POST /api/v1/hospital/mod/rounds/:roundId/complete - Complete physical round
router.post(
  '/:roundId/complete',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  completeRound,
);
router.post(
  '/:roundId/end',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  completeRound,
);

export default router;
