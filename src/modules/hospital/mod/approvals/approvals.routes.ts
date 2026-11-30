import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext, requireModOnDuty } from '../middleware/modShiftContext';
import {
  listPendingApprovals,
  getApprovalDetails,
  decideApproval,
  forwardApproval,
} from './approvals.controller';

const router = Router();

// GET /api/v1/hospital/mod/approvals & /pending - List pending approvals with MOD limits evaluation
router.get(
  '/',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  listPendingApprovals,
);

router.get(
  '/pending',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  listPendingApprovals,
);

// GET /api/v1/hospital/mod/approvals/:approvalId - Get approval details
router.get(
  '/:approvalId',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  getApprovalDetails,
);

// POST /api/v1/hospital/mod/approvals/:approvalId/decide - Decide approval (approve/reject within MOD limits)
router.post(
  '/:approvalId/decide',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  decideApproval,
);

router.post(
  '/:approvalId/approve',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  (req, res, next) => {
    req.body = { decision: 'approved', comment: req.body.comment || req.body.notes || 'Approved by MOD' };
    decideApproval(req, res, next);
  },
);

router.post(
  '/:approvalId/reject',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  (req, res, next) => {
    req.body = { decision: 'rejected', comment: req.body.comment || req.body.notes || req.body.reason || 'Rejected by MOD' };
    decideApproval(req, res, next);
  },
);

// POST /api/v1/hospital/mod/approvals/:approvalId/forward - Forward approval to Hospital Admin
router.post(
  '/:approvalId/forward',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  forwardApproval,
);

export default router;
