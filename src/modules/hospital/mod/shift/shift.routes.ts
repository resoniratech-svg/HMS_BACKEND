import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext, requireModOnDuty } from '../middleware/modShiftContext';
import * as shiftController from './shift.controller';

const router = Router();

// Current shift info
router.get('/shift/current', hospitalAuthorize('mod_operations', 'view'), modShiftContext, shiftController.getCurrentShiftHandler);

// Shift start (handover acknowledgement)
router.post('/shift/start', hospitalAuthorize('mod_operations', 'edit'), modShiftContext, requireModOnDuty, shiftController.startShiftHandler);

// Appoint acting MOD (Admin / Medical Superintendent)
router.post('/shifts/acting', hospitalAuthorize(['mod_operations', 'hospital_admin'], 'create'), shiftController.appointActingModHandler);

// List shifts & get shift by ID
router.get('/shifts', hospitalAuthorize('mod_operations', 'view'), shiftController.listShiftsHandler);
router.get('/shifts/:id', hospitalAuthorize('mod_operations', 'view'), shiftController.getShiftByIdHandler);

// Restricted patient operational access (break-glass)
router.post('/patients/:id/open', hospitalAuthorize('mod_operations', 'view'), modShiftContext, shiftController.openRestrictedPatientHandler);

export default router;
