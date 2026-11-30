import { Router } from 'express';
import { validate, validateQuery } from '../../../../middleware/validate';
import { excelMemoryUpload } from '../../../../middleware/upload';
import { hrAuthorize } from '../common/hrAuthorize';
import * as controller from './employees.controller';
import * as schemas from './employees.schemas';
import * as credController from '../credentials/credentials.controller';
import * as credSchemas from '../credentials/credentials.schemas';

const router = Router();

// Employee list & search
router.get(
  '/',
  hrAuthorize(),
  validateQuery(schemas.ListEmployeesQuerySchema),
  controller.listEmployeesHandler,
);

// Create employee
router.post(
  '/',
  hrAuthorize(['hr_executive', 'payroll_officer']),
  validate(schemas.CreateEmployeeSchema),
  controller.createEmployeeHandler,
);

// Bulk import via Excel (Must be declared before /:id)
router.post(
  '/import',
  hrAuthorize(['hr_executive']),
  excelMemoryUpload.single('file'),
  controller.importEmployeesHandler,
);

router.post(
  '/bulk-import',
  hrAuthorize(['hr_executive']),
  excelMemoryUpload.single('file'),
  controller.importEmployeesHandler,
);

router.post(
  '/import/confirm',
  hrAuthorize(['hr_executive']),
  controller.confirmImportHandler,
);

// Get single employee
router.get(
  '/:id',
  hrAuthorize(),
  controller.getEmployeeHandler,
);

// Update employee
router.put(
  '/:id',
  hrAuthorize(['hr_executive', 'payroll_officer']),
  validate(schemas.UpdateEmployeeSchema),
  controller.updateEmployeeHandler,
);

// Protected statutory & bank details (AES-256-GCM decrypted with audit)
router.get(
  '/:id/protected',
  hrAuthorize(['payroll_officer', 'hr_executive']),
  controller.getProtectedDataHandler,
);

router.get(
  '/:id/protected-fields',
  hrAuthorize(['payroll_officer', 'hr_executive']),
  controller.getProtectedDataHandler,
);

router.put(
  '/:id/protected',
  hrAuthorize(['payroll_officer']),
  validate(schemas.UpdateProtectedDataSchema),
  controller.updateProtectedDataHandler,
);

// Upload/add employee document
router.post(
  '/:id/documents',
  hrAuthorize(['hr_executive']),
  validate(schemas.AddDocumentSchema),
  controller.addDocumentHandler,
);

// Link existing user to employee
router.post(
  '/:id/link-user',
  hrAuthorize(['hr_executive']),
  validate(schemas.LinkUserSchema),
  controller.linkUserHandler,
);

// Submit login request to Admin for user account creation
router.post(
  '/:id/login-request',
  hrAuthorize(['hr_executive']),
  validate(schemas.LoginRequestSchema),
  controller.loginRequestHandler,
);

// Submit change request to Admin for user role/subRole update
router.post(
  '/:id/change-request',
  hrAuthorize(['hr_executive']),
  validate(schemas.ChangeRequestSchema),
  controller.changeRequestHandler,
);

// Employee referrals history
router.get(
  '/:id/referrals',
  hrAuthorize(['hr_executive'], { allowMarketing: true }),
  validateQuery(schemas.ReferralsQuerySchema),
  controller.getReferralsHandler,
);

// Credentials & Training sub-routes
router.post(
  '/:id/credentials',
  hrAuthorize(['hr_executive']),
  validate(credSchemas.AddCredentialSchema),
  credController.addCredentialHandler,
);

router.put(
  '/:id/credentials/:credId',
  hrAuthorize(['hr_executive']),
  validate(credSchemas.UpdateCredentialSchema),
  credController.updateCredentialHandler,
);

router.post(
  '/:id/credentials/:credId/verify',
  hrAuthorize(['hr_executive']),
  validate(credSchemas.VerifyCredentialSchema),
  credController.verifyCredentialHandler,
);

router.post(
  '/:id/trainings',
  hrAuthorize(['hr_executive']),
  validate(credSchemas.AddTrainingSchema),
  credController.addTrainingHandler,
);

export default router;
