import { Router } from 'express';
import { authenticate } from '../../../../middleware/authenticate';
import { tenantContext } from '../../common/tenantContext';
import { requireHospitalActive } from '../../common/requireHospitalActive';
import { branchScope } from '../../common/branchScope';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { validate } from '../../../../middleware/validate';
import { uuidParams } from '../../../../middleware/uuidParams';
import * as controller from './queue.controller';
import {
  IssueWalkinTokenSchema,
  CallNextSchema,
  QueueActionSchema,
} from './queue.schemas';

const router = Router();
uuidParams(router, 'id');

// ─── Public Waiting Room TV Display Feed (No Staff JWT Required) ─────────────
router.get('/public-display', controller.getPublicDisplay);

// ─── Protected Queue Management Endpoints ────────────────────────────────────
router.use(authenticate, tenantContext, requireHospitalActive, branchScope);

// Issue walk-in token
router.post(
  '/walk-in',
  hospitalAuthorize('registration', 'create'),
  validate(IssueWalkinTokenSchema),
  controller.issueWalkin,
);

// Call next patient in queue
router.post(
  '/call-next',
  hospitalAuthorize('registration', 'edit'),
  validate(CallNextSchema),
  controller.callNext,
);

// Live queue board
router.get(
  '/live-board',
  hospitalAuthorize('registration', 'view'),
  controller.getLiveBoard,
);

// Queue item status actions
router.post(
  '/:id/recall',
  hospitalAuthorize('registration', 'edit'),
  controller.recall,
);
router.get(
  '/:id/recall',
  hospitalAuthorize('registration', 'edit'),
  controller.recall,
);

router.post(
  '/:id/hold',
  hospitalAuthorize('registration', 'edit'),
  validate(QueueActionSchema),
  controller.hold,
);
router.get(
  '/:id/hold',
  hospitalAuthorize('registration', 'edit'),
  controller.hold,
);

router.post(
  '/:id/resume',
  hospitalAuthorize('registration', 'edit'),
  controller.resume,
);
router.get(
  '/:id/resume',
  hospitalAuthorize('registration', 'edit'),
  controller.resume,
);

router.post(
  '/:id/skip',
  hospitalAuthorize('registration', 'edit'),
  controller.skip,
);
router.get(
  '/:id/skip',
  hospitalAuthorize('registration', 'edit'),
  controller.skip,
);

router.post(
  '/:id/start-consult',
  hospitalAuthorize('registration', 'edit'),
  controller.startConsult,
);
router.get(
  '/:id/start-consult',
  hospitalAuthorize('registration', 'edit'),
  controller.startConsult,
);

router.post(
  '/:id/complete-consult',
  hospitalAuthorize('registration', 'edit'),
  controller.completeConsult,
);
router.get(
  '/:id/complete-consult',
  hospitalAuthorize('registration', 'edit'),
  controller.completeConsult,
);

export default router;
