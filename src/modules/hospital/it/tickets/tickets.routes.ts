import { Router } from 'express';
import { validate, validateQuery } from '../../../../middleware/validate';
import { ticketAttachmentUpload } from '../../../../middleware/upload';
import { requireItAdmin, requireItHelpdesk } from '../common/itAuthorize';
import * as ctrl from './tickets.controller';
import * as schemas from './tickets.schemas';

const router = Router();

// Middleware: helpdesk + admin can read/manage tickets
// 1. IT Ticket Creation (by IT staff)
router.post(
  '/',
  requireItHelpdesk(),
  ticketAttachmentUpload.array('attachments', 5),
  validate(schemas.CreateTicketByItSchema),
  ctrl.createTicketHandler,
);

// 2. IT Tickets Queue with Filters & Counters
router.get(
  '/',
  requireItHelpdesk(),
  validateQuery(schemas.FilterTicketsSchema),
  ctrl.listTicketsHandler,
);

// 3. Ticket Details
router.get('/:id', requireItHelpdesk(), ctrl.getTicketHandler);

// 3b. Update Ticket Details (category, priority, description, locationId, deviceId)
router.patch(
  '/:id',
  requireItHelpdesk(),
  validate(schemas.UpdateTicketSchema),
  ctrl.updateTicketHandler,
);
router.put(
  '/:id',
  requireItHelpdesk(),
  validate(schemas.UpdateTicketSchema),
  ctrl.updateTicketHandler,
);

// 4. Ticket Assignment
router.post(
  '/:id/assign',
  requireItHelpdesk(),
  validate(schemas.AssignTicketSchema),
  ctrl.assignTicketHandler,
);
router.patch(
  '/:id/assign',
  requireItHelpdesk(),
  validate(schemas.AssignTicketSchema),
  ctrl.assignTicketHandler,
);
router.put(
  '/:id/assign',
  requireItHelpdesk(),
  validate(schemas.AssignTicketSchema),
  ctrl.assignTicketHandler,
);

// 5. Add Comment to Thread
router.post(
  '/:id/comment',
  requireItHelpdesk(),
  ticketAttachmentUpload.array('attachments', 5),
  validate(schemas.AddCommentSchema),
  ctrl.addCommentHandler,
);

// 6. Update Status
router.post(
  '/:id/status',
  requireItHelpdesk(),
  validate(schemas.UpdateStatusSchema),
  ctrl.updateStatusHandler,
);
router.patch(
  '/:id/status',
  requireItHelpdesk(),
  validate(schemas.UpdateStatusSchema),
  ctrl.updateStatusHandler,
);
router.put(
  '/:id/status',
  requireItHelpdesk(),
  validate(schemas.UpdateStatusSchema),
  ctrl.updateStatusHandler,
);

// 7. Link Hardware Device
router.post(
  '/:id/link-device',
  requireItHelpdesk(),
  validate(schemas.LinkDeviceSchema),
  ctrl.linkDeviceHandler,
);
router.patch(
  '/:id/link-device',
  requireItHelpdesk(),
  validate(schemas.LinkDeviceSchema),
  ctrl.linkDeviceHandler,
);
router.put(
  '/:id/link-device',
  requireItHelpdesk(),
  validate(schemas.LinkDeviceSchema),
  ctrl.linkDeviceHandler,
);

// 8. Escalate to Platform Support Ticket (Admin only per Rule T2)
router.post(
  '/:id/escalate-platform',
  requireItAdmin(),
  validate(schemas.EscalatePlatformSchema),
  ctrl.escalatePlatformHandler,
);

// 9. Resolve Ticket
router.post(
  '/:id/resolve',
  requireItHelpdesk(),
  validate(schemas.ResolveTicketSchema),
  ctrl.resolveTicketHandler,
);
router.patch(
  '/:id/resolve',
  requireItHelpdesk(),
  validate(schemas.ResolveTicketSchema),
  ctrl.resolveTicketHandler,
);
router.put(
  '/:id/resolve',
  requireItHelpdesk(),
  validate(schemas.ResolveTicketSchema),
  ctrl.resolveTicketHandler,
);

// 10. Close Ticket
router.post('/:id/close', requireItHelpdesk(), ctrl.closeTicketHandler);
router.patch('/:id/close', requireItHelpdesk(), ctrl.closeTicketHandler);
router.put('/:id/close', requireItHelpdesk(), ctrl.closeTicketHandler);

// 11. Reopen Ticket
router.post(
  '/:id/reopen',
  requireItHelpdesk(),
  validate(schemas.ReopenTicketSchema),
  ctrl.reopenTicketHandler,
);
router.patch(
  '/:id/reopen',
  requireItHelpdesk(),
  validate(schemas.ReopenTicketSchema),
  ctrl.reopenTicketHandler,
);
router.put(
  '/:id/reopen',
  requireItHelpdesk(),
  validate(schemas.ReopenTicketSchema),
  ctrl.reopenTicketHandler,
);

// 12. Cancel Ticket
router.post(
  '/:id/cancel',
  requireItHelpdesk(),
  validate(schemas.CancelTicketSchema),
  ctrl.cancelTicketHandler,
);
router.patch(
  '/:id/cancel',
  requireItHelpdesk(),
  validate(schemas.CancelTicketSchema),
  ctrl.cancelTicketHandler,
);

export default router;
