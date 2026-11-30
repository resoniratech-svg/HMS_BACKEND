import { Router } from 'express';
import { requireItHelpdesk } from '../common/itAuthorize';
import { AccessController } from './access.controller';

// Users Access Support Router (/users)
export const usersAccessRouter = Router();

// Static routes declared FIRST before parameterized /:id routes
usersAccessRouter.get('/', requireItHelpdesk(), AccessController.listUsers);
usersAccessRouter.get('/access-requests', requireItHelpdesk(), AccessController.listAccessRequests);
usersAccessRouter.post('/access-request', requireItHelpdesk(), AccessController.createAccessRequest);

// Parameterized user routes
usersAccessRouter.get(['/:id', '/:id/summary'], requireItHelpdesk(), AccessController.getUserSummary);
usersAccessRouter.get('/:id/login-history', requireItHelpdesk(), AccessController.getLoginHistory);
usersAccessRouter.post('/:id/unlock', requireItHelpdesk(), AccessController.unlockUser);
usersAccessRouter.post('/:id/lock', requireItHelpdesk(), AccessController.lockUser);
usersAccessRouter.post('/:id/reset-password', requireItHelpdesk(), AccessController.resetPassword);
usersAccessRouter.post('/:id/logout-all', requireItHelpdesk(), AccessController.logoutAllSessions);
usersAccessRouter.post('/:id/access-request', requireItHelpdesk(), AccessController.createAccessRequest);

// Security Watch Threat Detection Router (/security-watch)
export const securityWatchRouter = Router();

securityWatchRouter.get('/', requireItHelpdesk(), AccessController.getSecurityWatch);

// Combined access router for `/access`
const accessRouter = Router();
accessRouter.use('/users', usersAccessRouter);
accessRouter.use('/security-watch', securityWatchRouter);
accessRouter.get('/requests', requireItHelpdesk(), AccessController.listAccessRequests);
accessRouter.post('/requests', requireItHelpdesk(), AccessController.createAccessRequest);

export default accessRouter;
