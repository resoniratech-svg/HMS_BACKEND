import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../../../middleware/authenticate';
import { tenantContext } from '../../common/tenantContext';
import { requireHospitalActive } from '../../common/requireHospitalActive';
import { validate } from '../../../../middleware/validate';
import { ticketAttachmentUpload } from '../../../../middleware/upload';
import * as ctrl from './tickets.controller';
import * as schemas from './tickets.schemas';

const router = Router();

// Self-service middleware stack (available to all active hospital staff users across any portal)
router.use(
  authenticate,
  tenantContext,
  requirePasswordChanged,
  requireHospitalActive,
);

// 1. Report IT Issue / Create Ticket
router.post(
  ['/', '/tickets'],
  ticketAttachmentUpload.array('attachments', 5),
  validate(schemas.CreateTicketSelfServiceSchema),
  ctrl.createSelfServiceTicketHandler,
);

// 2. View My Reported Tickets
router.get(['/', '/tickets'], ctrl.listSelfServiceTicketsHandler);

// 3. View Ticket Details & Visible Thread
router.get(['/:id', '/tickets/:id'], ctrl.getSelfServiceTicketHandler);

// 4. Add Comment / Reply
router.post(
  ['/:id/comment', '/tickets/:id/comment'],
  ticketAttachmentUpload.array('attachments', 5),
  validate(schemas.SelfServiceCommentSchema),
  ctrl.addSelfServiceCommentHandler,
);

// 5. Confirm Resolution & Close
router.post(
  ['/:id/confirm-resolved', '/tickets/:id/confirm-resolved'],
  ctrl.confirmResolvedHandler,
);
router.patch(
  ['/:id/confirm-resolved', '/tickets/:id/confirm-resolved'],
  ctrl.confirmResolvedHandler,
);
router.put(
  ['/:id/confirm-resolved', '/tickets/:id/confirm-resolved'],
  ctrl.confirmResolvedHandler,
);

// 6. Cancel Ticket (by Raiser)
router.post(
  ['/:id/cancel', '/tickets/:id/cancel'],
  validate(schemas.CancelTicketSchema),
  ctrl.cancelSelfServiceTicketHandler,
);
router.patch(
  ['/:id/cancel', '/tickets/:id/cancel'],
  validate(schemas.CancelTicketSchema),
  ctrl.cancelSelfServiceTicketHandler,
);

export default router;
