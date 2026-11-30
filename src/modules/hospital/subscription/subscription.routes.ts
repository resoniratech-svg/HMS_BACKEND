import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { validate } from '../../../middleware/validate';
import * as subController from './subscription.controller';
import * as schemas from './subscription.schemas';

const router = Router();

router.use(authenticate, tenantContext, requireHospitalActive);

// Package details & upgrade
router.get(
  '/subscription/package',
  hospitalAuthorize('subscription', 'view'),
  subController.getPackageInfo,
);

router.post(
  '/subscription/upgrade-request',
  hospitalAuthorize('subscription', 'create'),
  validate(schemas.upgradeRequestSchema),
  subController.createUpgradeRequest,
);

// Platform invoices
router.get(
  '/subscription/invoices',
  hospitalAuthorize('subscription', 'view'),
  subController.getInvoices,
);

router.get(
  '/subscription/invoices/:id/pdf',
  hospitalAuthorize('subscription', 'view'),
  subController.getInvoicePdf,
);

// Support tickets
router.get(
  '/support/tickets',
  hospitalAuthorize('support', 'view'),
  subController.getSupportTickets,
);

router.get(
  '/support/tickets/:id',
  hospitalAuthorize('support', 'view'),
  subController.getSupportTicket,
);

router.post(
  '/support/tickets',
  hospitalAuthorize('support', 'create'),
  validate(schemas.createSupportTicketSchema),
  subController.createSupportTicket,
);

router.post(
  '/support/tickets/:id/messages',
  hospitalAuthorize('support', 'edit'),
  validate(schemas.addTicketMessageSchema),
  subController.addTicketMessage,
);

// Announcements
router.get(
  '/support/announcements',
  hospitalAuthorize('support', 'view'),
  subController.getAnnouncements,
);

export default router;
