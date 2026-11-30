import { Router } from 'express';
import { authenticate } from '../../../../middleware/authenticate';
import { tenantContext } from '../../common/tenantContext';
import { requireHospitalActive } from '../../common/requireHospitalActive';
import { branchScope } from '../../common/branchScope';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { validate } from '../../../../middleware/validate';
import { uuidParams } from '../../../../middleware/uuidParams';
import * as controller from './appointments.controller';
import {
  BookAppointmentSchema,
  RescheduleAppointmentSchema,
  CancelAppointmentSchema,
  MarkArrivedSchema,
} from './appointments.schemas';

const router = Router();
uuidParams(router, 'id', 'patientId');

// Global middleware
router.use(authenticate, tenantContext, requireHospitalActive, branchScope);

// Slots and follow-up checks
router.get(
  '/slots',
  hospitalAuthorize('registration', 'view'),
  controller.getDoctorSlots,
);

router.get(
  '/free-followup-check/:patientId',
  hospitalAuthorize('registration', 'view'),
  controller.checkFreeFollowUp,
);

// Reminders
router.get(
  '/reminders',
  hospitalAuthorize('registration', 'view'),
  controller.getReminders,
);

// List appointments
router.get(
  '/',
  hospitalAuthorize('registration', 'view'),
  controller.listAppointments,
);

// Book appointment
router.post(
  '/',
  hospitalAuthorize('registration', 'create'),
  validate(BookAppointmentSchema),
  controller.bookAppointment,
);

// Reschedule appointment
router.patch(
  '/:id/reschedule',
  hospitalAuthorize('registration', 'edit'),
  validate(RescheduleAppointmentSchema),
  controller.rescheduleAppointment,
);

// Cancel appointment
router.post(
  '/:id/cancel',
  hospitalAuthorize('registration', 'edit'),
  validate(CancelAppointmentSchema),
  controller.cancelAppointment,
);

// Mark arrived (issues token & enqueues)
router.post(
  '/:id/arrived',
  hospitalAuthorize('registration', 'edit'),
  validate(MarkArrivedSchema),
  controller.markArrived,
);

export default router;
