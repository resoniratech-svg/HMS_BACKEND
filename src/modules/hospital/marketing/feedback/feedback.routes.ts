import { Router } from 'express';
import { feedbackController } from './feedback.controller';
import { marketingAuthorize } from '../common/marketingAuthorize';

const router = Router();

// List approved testimonials
router.get(
  '/testimonials',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  feedbackController.listTestimonials
);

// List patient feedback records
router.get(
  '/',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  feedbackController.listFeedback
);

// Request feedback for an encounter
router.post(
  ['/', '/request', '/generate-token', '/token'],
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  feedbackController.requestFeedback
);

// Get single feedback details
router.get(
  '/:id',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  feedbackController.getFeedbackById
);

// Promote feedback to marketing testimonial with written consent
router.post(
  '/:id/testimonial',
  marketingAuthorize(['marketing_manager', 'pro']),
  feedbackController.approveTestimonial
);

export default router;
