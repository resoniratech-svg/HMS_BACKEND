import { Router } from 'express';
import { validate } from '../../../../middleware/validate';
import { requireItAdmin, requireItHelpdesk } from '../common/itAuthorize';
import * as ctrl from './downtime.controller';
import * as schemas from './downtime.schemas';

const router = Router();

// 1. Current Active / Back-Entry Downtime (Helpdesk + Admin)
router.get('/active', requireItHelpdesk(), ctrl.getActiveDowntime);

// 2. Schedule Planned Maintenance (Admin only per Rule T2)
router.post(
  '/schedule',
  requireItAdmin(),
  validate(schemas.ScheduleDowntimeSchema),
  ctrl.scheduleDowntime,
);

// 3. Declare Unplanned Outage (Admin only per Rule T2)
router.post(
  '/declare',
  requireItAdmin(),
  validate(schemas.DeclareDowntimeSchema),
  ctrl.declareDowntime,
);

// 4. Ward Downtime Printouts Freshness & Links (Helpdesk + Admin)
router.get('/printouts', requireItHelpdesk(), ctrl.getDowntimePrintouts);

// 5. Downtime Readiness Check (Helpdesk + Admin)
router.post(
  '/readiness-check',
  requireItHelpdesk(),
  validate(schemas.ReadinessCheckSchema),
  ctrl.recordReadinessCheck,
);

// 6. Downtime History List
router.get('/', requireItHelpdesk(), ctrl.listDowntimeEvents);

// 7. Downtime Event Operations
router.get('/:id', requireItHelpdesk(), ctrl.getDowntimeById);
router.get('/:id/summary', requireItHelpdesk(), ctrl.getDowntimeSummaryPdf);

// 8. Lifecycle Transitions
router.post('/:id/start', requireItAdmin(), ctrl.startDowntime);
router.patch('/:id/start', requireItAdmin(), ctrl.startDowntime);

router.post(
  '/:id/note',
  requireItHelpdesk(),
  validate(schemas.AddDowntimeNoteSchema),
  ctrl.addTimelineNote,
);

router.post(
  '/:id/end',
  requireItAdmin(),
  validate(schemas.EndDowntimeSchema),
  ctrl.endDowntime,
);
router.patch(
  '/:id/end',
  requireItAdmin(),
  validate(schemas.EndDowntimeSchema),
  ctrl.endDowntime,
);

router.post(
  ['/:id/close-back-entry', '/:id/close-backentry'],
  requireItAdmin(),
  validate(schemas.CloseBackEntrySchema),
  ctrl.closeBackEntry,
);
router.patch(
  ['/:id/close-back-entry', '/:id/close-backentry'],
  requireItAdmin(),
  validate(schemas.CloseBackEntrySchema),
  ctrl.closeBackEntry,
);

router.post('/:id/cancel', requireItAdmin(), ctrl.cancelDowntime);
router.patch('/:id/cancel', requireItAdmin(), ctrl.cancelDowntime);

export default router;
