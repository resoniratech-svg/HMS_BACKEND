import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext, requireModOnDuty } from '../middleware/modShiftContext';
import {
  listMlc,
  getMlcDetails,
  updatePoliceIntimation,
  recordPoliceVisit,
  updateMlcStatus,
  listVip,
  addVipNote,
  listDeaths,
  updateDeathChecklist,
  listAbsconded,
  recordAbscondedPoliceIntimation,
} from './specialPatients.controller';

const router = Router();

// =================== MLC ROUTES ===================
router.get(
  '/mlc',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  listMlc,
);
router.get(
  '/mlc/:encounterId',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  getMlcDetails,
);
router.patch(
  '/mlc/:encounterId/intimation',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  updatePoliceIntimation,
);
router.post(
  '/mlc/:encounterId/intimation',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  updatePoliceIntimation,
);
router.post(
  '/mlc/:encounterId/police-visit',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  recordPoliceVisit,
);
router.patch(
  '/mlc/:encounterId/status',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  updateMlcStatus,
);
router.post(
  '/mlc/:encounterId/status',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  updateMlcStatus,
);

// =================== VIP ROUTES ===================
router.get(
  '/vip',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  listVip,
);
router.post(
  '/vip/:encounterId/note',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  addVipNote,
);

// =================== DEATHS ROUTES ===================
router.get(
  '/deaths',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  listDeaths,
);
router.post(
  '/deaths/:encounterId/checklist',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  updateDeathChecklist,
);

// =================== LAMA / ABSCONDED ROUTES ===================
router.get(
  '/absconded',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  listAbsconded,
);
router.post(
  '/absconded/:encounterId/police-intimation',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  recordAbscondedPoliceIntimation,
);

export default router;
