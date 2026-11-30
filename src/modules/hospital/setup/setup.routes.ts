import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { branchScope } from '../common/branchScope';
import { validate } from '../../../middleware/validate';
import * as setupController from './setup.controller';
import * as schemas from './setup.schemas';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
});

// All setup routes require authentication, tenant context and active hospital
router.use(authenticate, tenantContext, requireHospitalActive);

// ─── Setup Wizard ──────────────────────────────────────────────────────────

router.get(
  ['/setup/wizard', '/wizard'],
  hospitalAuthorize('settings', 'view'),
  setupController.getWizardProgress,
);

router.patch(
  ['/setup/wizard', '/wizard'],
  hospitalAuthorize('settings', 'edit'),
  setupController.updateWizardProgress,
);

router.post(
  ['/setup/wizard/complete', '/wizard/complete'],
  hospitalAuthorize('settings', 'edit'),
  setupController.completeWizard,
);

// ─── Settings Routes ─────────────────────────────────────────────────────────

router.get(
  '/settings/numbering/preview',
  hospitalAuthorize('settings', 'view'),
  setupController.previewNumbering,
);

router.post(
  '/settings/escalation/test',
  hospitalAuthorize('settings', 'edit'),
  validate(schemas.TestEscalationSchema),
  setupController.testEscalation,
);

router.post(
  '/notifications-settings/test',
  hospitalAuthorize('settings', 'edit'),
  validate(schemas.TestNotificationSchema),
  setupController.testNotification,
);

router.get(
  '/settings',
  hospitalAuthorize('settings', 'view'),
  setupController.getAllSettings,
);

router.get(
  '/settings/:section',
  hospitalAuthorize(['settings', 'marketing', 'live_tracking'], 'view'),
  setupController.getSection,
);

router.put(
  '/settings/:section',
  hospitalAuthorize(['settings', 'marketing', 'live_tracking'], 'edit'),
  validate(schemas.UpdateSettingSectionSchema),
  setupController.updateSection,
);

router.post(
  '/settings/:section/reset',
  hospitalAuthorize(['settings', 'marketing', 'live_tracking'], 'edit'),
  setupController.resetSection,
);

// ─── Bed Board ─────────────────────────────────────────────────────────────

router.get(
  ['/bed-board', '/locations/bed-board'],
  hospitalAuthorize('registration', 'view'),
  branchScope,
  setupController.getBedBoard,
);

// ─── Locations Routes ───────────────────────────────────────────────────────

router.get(
  '/locations/export',
  hospitalAuthorize('registration', 'export'),
  setupController.exportLocations,
);

router.post(
  '/locations/import',
  hospitalAuthorize('registration', 'create'),
  upload.single('file'),
  setupController.importLocations,
);

router.post(
  '/locations/beds/bulk',
  hospitalAuthorize('registration', 'create'),
  validate(schemas.BulkBedSchema),
  setupController.bulkCreateBeds,
);

router.post(
  '/locations/beds/:id/block',
  hospitalAuthorize('registration', 'edit'),
  validate(schemas.BlockBedSchema),
  setupController.blockBed,
);

router.post(
  '/locations/beds/:id/unblock',
  hospitalAuthorize('registration', 'edit'),
  setupController.unblockBed,
);

router.get(
  '/locations',
  hospitalAuthorize('registration', 'view'),
  branchScope,
  setupController.listLocations,
);

router.get(
  '/locations/:id',
  hospitalAuthorize('registration', 'view'),
  branchScope,
  setupController.getLocation,
);

router.post(
  '/locations',
  hospitalAuthorize('registration', 'create'),
  branchScope,
  validate(schemas.CreateLocationSchema),
  setupController.createLocation,
);

router.patch(
  '/locations/:id',
  hospitalAuthorize('registration', 'edit'),
  validate(schemas.UpdateLocationSchema),
  setupController.updateLocation,
);

router.patch(
  '/locations/:id/status',
  hospitalAuthorize('registration', 'edit'),
  validate(schemas.UpdateLocationStatusSchema),
  setupController.updateLocationStatus,
);

// ─── Departments Routes ────────────────────────────────────────────────────

router.get(
  '/departments/export',
  hospitalAuthorize('settings', 'export'),
  setupController.exportDepartments,
);

router.post(
  '/departments/import',
  hospitalAuthorize('settings', 'create'),
  upload.single('file'),
  setupController.importDepartments,
);

router.get(
  '/departments',
  hospitalAuthorize('settings', 'view'),
  branchScope,
  setupController.listDepartments,
);

router.get(
  '/departments/:id',
  hospitalAuthorize('settings', 'view'),
  branchScope,
  setupController.getDepartment,
);

router.post(
  '/departments',
  hospitalAuthorize('settings', 'create'),
  branchScope,
  validate(schemas.CreateDepartmentSchema),
  setupController.createDepartment,
);

router.patch(
  '/departments/:id',
  hospitalAuthorize('settings', 'edit'),
  validate(schemas.UpdateDepartmentSchema),
  setupController.updateDepartment,
);

router.patch(
  '/departments/:id/status',
  hospitalAuthorize('settings', 'edit'),
  validate(schemas.UpdateDepartmentStatusSchema),
  setupController.updateDepartmentStatus,
);

// ─── Print Templates Routes ────────────────────────────────────────────────

router.get(
  '/print-templates',
  hospitalAuthorize('settings', 'view'),
  setupController.listPrintTemplates,
);

router.get(
  '/print-templates/:code',
  hospitalAuthorize('settings', 'view'),
  setupController.getPrintTemplate,
);

router.put(
  '/print-templates/:code',
  hospitalAuthorize('settings', 'edit'),
  validate(schemas.UpdatePrintTemplateSchema),
  setupController.updatePrintTemplate,
);

router.post(
  '/print-templates/:code/preview',
  hospitalAuthorize('settings', 'view'),
  setupController.previewPrintTemplate,
);

router.post(
  '/print-templates/:code/reset',
  hospitalAuthorize('settings', 'edit'),
  setupController.resetPrintTemplate,
);

export default router;
