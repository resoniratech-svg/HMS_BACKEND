import { Router } from 'express';
import { requireItAdmin, requireItHelpdesk } from '../common/itAuthorize';
import { IntegrationsController } from './integrations.controller';

const router = Router();

// 1. Integration Health Overview (Helpdesk + Admin)
router.get('/health', requireItHelpdesk(), IntegrationsController.getHealth);

// 2. Interface Keys Registry (Helpdesk + Admin view metadata)
router.get(
  ['/keys', '/keys/:integration', '/:integration/keys'],
  requireItHelpdesk(),
  IntegrationsController.getKeys,
);

// 3. Key Rotation & IP Allowlist Management (Admin only)
router.post(
  ['/keys/:integration/rotate', '/keys/:integration/:source/rotate'],
  requireItAdmin(),
  IntegrationsController.rotateKey,
);
router.post(
  ['/keys/:integration/revoke-secondary', '/keys/:integration/:source/revoke-secondary'],
  requireItAdmin(),
  IntegrationsController.revokePreviousKey,
);
router.put(
  ['/keys/:integration/allowed-ips', '/keys/:integration/:source/allowed-ips'],
  requireItAdmin(),
  IntegrationsController.updateAllowedIps,
);
router.patch(
  ['/keys/:integration/allowed-ips', '/keys/:integration/:source/allowed-ips'],
  requireItAdmin(),
  IntegrationsController.updateAllowedIps,
);

// 4. Events & Retry (Helpdesk + Admin)
// Declare static and ID-based events endpoints before parameterized :integration/events to prevent shadowing
router.get('/events', requireItHelpdesk(), IntegrationsController.getEvents);
router.get('/events/:id', requireItHelpdesk(), IntegrationsController.getEventById);
router.post('/events/:id/retry', requireItHelpdesk(), IntegrationsController.retryEvent);
router.get('/:integration/events', requireItHelpdesk(), IntegrationsController.getEvents);

// 5. Escalate to Platform Support Ticket (Admin only)
router.post('/:integration/platform-ticket', requireItAdmin(), IntegrationsController.escalatePlatformTicket);

export default router;
