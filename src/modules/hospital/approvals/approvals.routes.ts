import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { branchScope } from '../common/branchScope';
import { validate } from '../../../middleware/validate';
import * as approvalsController from './approvals.controller';
import * as schemas from './approvals.schemas';

const router = Router();

router.use(authenticate, tenantContext, requireHospitalActive);

router.get(
  '/approvals/summary',
  hospitalAuthorize('approvals', 'view'),
  approvalsController.getApprovalSummary,
);

router.get(
  ['/approvals/delegations', '/approvals/delegation'],
  hospitalAuthorize('approvals', 'view'),
  approvalsController.listDelegations,
);

router.post(
  ['/approvals/delegation', '/approvals/delegations'],
  hospitalAuthorize('approvals', 'approve'),
  validate(schemas.DelegateAuthoritySchema),
  approvalsController.delegateAuthority,
);

router.get(
  '/approvals',
  hospitalAuthorize(['approvals', 'marketing'], 'view'),
  branchScope,
  approvalsController.listApprovals,
);

router.post(
  '/approvals',
  hospitalAuthorize(['approvals', 'marketing'], 'create'),
  branchScope,
  validate(schemas.RequestApprovalSchema),
  approvalsController.requestApproval,
);

router.get(
  '/approvals/:id',
  hospitalAuthorize(['approvals', 'marketing'], 'view'),
  approvalsController.getApproval,
);

router.post(
  ['/approvals/:id/decide', '/approvals/:id/approve'],
  hospitalAuthorize(['approvals', 'marketing'], 'approve'),
  (req, res, next) => {
    if (req.path.endsWith('/approve')) {
      req.body = {
        decision: 'approve',
        comment: req.body.notes || req.body.comment || req.body.reason || 'Approved',
      };
    }
    next();
  },
  validate(schemas.DecideApprovalSchema),
  approvalsController.decideApproval,
);

router.post(
  '/approvals/:id/reject',
  hospitalAuthorize(['approvals', 'marketing'], 'approve'),
  (req, res, next) => {
    req.body = {
      decision: 'reject',
      comment: req.body.reason || req.body.comment || req.body.notes || 'Rejected',
    };
    next();
  },
  validate(schemas.DecideApprovalSchema),
  approvalsController.decideApproval,
);

router.post(
  '/approvals/:id/delegate',
  hospitalAuthorize('approvals', 'approve'),
  validate(schemas.DelegateApprovalSchema),
  approvalsController.delegateApproval,
);

export default router;
