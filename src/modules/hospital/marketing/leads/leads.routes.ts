import { Router } from 'express';
import { leadsController } from './leads.controller';
import { marketingAuthorize } from '../common/marketingAuthorize';

const router = Router();

// Aggregate conversion funnel
router.get(
  '/funnel',
  marketingAuthorize(['marketing_manager', 'pro', 'referral_coordinator']),
  leadsController.getFunnel
);

// List leads
router.get(
  '/',
  marketingAuthorize(['marketing_manager', 'pro', 'referral_coordinator']),
  leadsController.listLeads
);

// Create new lead
router.post(
  '/',
  marketingAuthorize(['marketing_manager', 'pro', 'referral_coordinator']),
  leadsController.createLead
);

// Get single lead details
router.get(
  '/:id',
  marketingAuthorize(['marketing_manager', 'pro', 'referral_coordinator']),
  leadsController.getLeadById
);

// Update lead details
router.put(
  '/:id',
  marketingAuthorize(['marketing_manager', 'pro', 'referral_coordinator']),
  leadsController.updateLead
);

router.patch(
  '/:id',
  marketingAuthorize(['marketing_manager', 'pro', 'referral_coordinator']),
  leadsController.updateLead
);

// Record followup interaction
router.post(
  '/:id/followup',
  marketingAuthorize(['marketing_manager', 'pro', 'referral_coordinator']),
  leadsController.recordFollowup
);

// Request appointment (dispatches task to Receptionist queue)
router.post(
  '/:id/appointment-request',
  marketingAuthorize(['marketing_manager', 'pro', 'referral_coordinator']),
  leadsController.requestAppointment
);

// Close lead
router.post(
  '/:id/close',
  marketingAuthorize(['marketing_manager', 'pro', 'referral_coordinator']),
  leadsController.closeLead
);

export default router;
