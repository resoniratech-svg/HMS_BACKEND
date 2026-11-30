import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { validate } from '../../../middleware/validate';
import * as notificationsController from './notifications.controller';
import * as schemas from './notifications.schemas';

const router = Router();

router.use(authenticate, tenantContext, requireHospitalActive);

router.get(
  '/notifications',
  hospitalAuthorize(['notifications', 'marketing'], 'view'),
  notificationsController.getNotifications,
);

router.get(
  '/notifications/unread-count',
  hospitalAuthorize(['notifications', 'marketing'], 'view'),
  notificationsController.getUnreadCount,
);

router.all(
  ['/notifications/read-all', '/notifications/mark-all-read'],
  hospitalAuthorize(['notifications', 'marketing'], 'edit'),
  notificationsController.markAllAsRead,
);

router.all(
  ['/notifications/:id/read', '/notifications/:id/mark-read'],
  hospitalAuthorize(['notifications', 'marketing'], 'edit'),
  notificationsController.markAsRead,
);

router.get(
  '/notifications/preferences',
  hospitalAuthorize(['notifications', 'marketing'], 'view'),
  notificationsController.getPreferences,
);

router.patch(
  '/notifications/preferences',
  hospitalAuthorize(['notifications', 'marketing'], 'edit'),
  validate(schemas.updateNotificationPrefsSchema),
  notificationsController.updatePreferences,
);

export default router;
