import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, requirePasswordChanged } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { ticketAttachmentUpload } from '../../middleware/upload';
import { uuidParams } from '../../middleware/uuidParams';
import { CreateTicketSchema, UpdateTicketSchema, AddMessageSchema, AccessRequestSchema, AccessDecisionSchema } from './support.schemas';
import * as ctrl from './support.controller';

// Support → Tickets (spec 10.1, 10.2), mounted at /tickets
const router = Router();
uuidParams(router, 'id');
const guard = [authenticate, requirePasswordChanged];

router.get('/', ...guard, authorize('support', 'read'), ctrl.listTickets);
router.post('/', ...guard, authorize('support', 'write'), ticketAttachmentUpload.array('attachments', 5), validate(CreateTicketSchema), ctrl.createTicket);
router.get('/:id', ...guard, authorize('support', 'read'), ctrl.getTicket);
router.post('/:id/messages', ...guard, authorize('support', 'write'), validate(AddMessageSchema), ctrl.addMessage);
router.patch('/:id', ...guard, authorize('support', 'write'), validate(UpdateTicketSchema), ctrl.updateTicket);
router.post('/:id/access-request', ...guard, authorize('support', 'write'), validate(AccessRequestSchema), ctrl.requestAccess);
router.post('/:id/access-revoke', ...guard, authorize('support', 'write'), ctrl.revokeAccess);

export default router;

// Hospital-side endpoint used by the hospital Admin portal:
// POST /api/v1/hospital/support-access/:ticketId/decision
function requireHospitalAdmin(req: Request, res: Response, next: NextFunction): void {
  if (req.user?.role !== 'hospital_admin' || !req.user.hospitalId) {
    res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Only hospital admins can decide on support access' });
    return;
  }
  next();
}

export const hospitalSupportAccessRouter = Router();
uuidParams(hospitalSupportAccessRouter, 'ticketId');
hospitalSupportAccessRouter.post(
  '/:ticketId/decision',
  authenticate, requirePasswordChanged, requireHospitalAdmin, validate(AccessDecisionSchema), ctrl.decideAccess,
);
