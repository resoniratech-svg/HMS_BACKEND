import { Router } from 'express';
import { campsController } from './camps.controller';
import { marketingAuthorize } from '../common/marketingAuthorize';
import { excelMemoryUpload } from '../../../../middleware/upload';

const router = Router();

// Excel participant template
router.get(
  '/template',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'pro']),
  campsController.downloadTemplate
);

// List health camps
router.get(
  '/',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'pro', 'referral_coordinator']),
  campsController.listCamps
);

// Create health camp
router.post(
  '/',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'pro']),
  campsController.createCamp
);

// Get single health camp
router.get(
  '/:id',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'pro', 'referral_coordinator']),
  campsController.getCampById
);

// Update health camp
router.put(
  '/:id',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'pro']),
  campsController.updateCamp
);

router.patch(
  '/:id',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'pro']),
  campsController.updateCamp
);

// Approve / Reject camp (Manager or Admin)
router.post(
  '/:id/approve',
  marketingAuthorize(['marketing_manager']),
  campsController.approveCamp
);

router.post(
  '/:id/approval',
  marketingAuthorize(['marketing_manager', 'pro']),
  campsController.approveCamp
);

// Complete camp
router.post(
  '/:id/complete',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'pro']),
  campsController.completeCamp
);

// Cancel camp
router.post(
  '/:id/cancel',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'pro']),
  campsController.cancelCamp
);

// Register participant at camp
router.post(
  '/:id/participants',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'pro']),
  campsController.registerParticipant
);

// List registered participants
router.get(
  '/:id/participants',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'pro', 'referral_coordinator']),
  campsController.listParticipants
);

// Download participant referral slip PDF
router.get(
  '/:id/participants/:slipNo/slip',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'pro', 'referral_coordinator']),
  campsController.downloadParticipantSlip
);

router.get(
  '/:id/participants/:slipNo/referral-slip',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'pro', 'referral_coordinator']),
  campsController.downloadParticipantSlip
);

// Import participants from Excel
router.post(
  '/:id/participants/import',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'pro']),
  excelMemoryUpload.single('file'),
  campsController.importParticipants
);

router.post(
  '/:id/upload-participants',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'pro']),
  excelMemoryUpload.single('file'),
  campsController.importParticipants
);

// Get camp conversion outcomes (shielded)
router.get(
  '/:id/conversions',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'referral_coordinator', 'pro']),
  campsController.getConversions
);

// Route camp expenses to draft PaymentOut (Accounts review)
router.post(
  '/:id/expenses',
  marketingAuthorize(['camp_coordinator', 'marketing_manager', 'pro']),
  campsController.recordExpenses
);

export default router;
