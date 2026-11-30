import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../../../../config/env';
import { publicMarketingController } from './public.controller';

const router = Router({ mergeParams: true });

const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  message: {
    success: false,
    code: 'RATE_LIMITED',
    message: 'Too many requests, please try again later',
  },
});

router.use(publicLimiter);

// ─── Public Feedback Endpoints ────────────────────────────────────────────────
// GET feedback form context
router.get('/feedback/:token', publicMarketingController.getFeedbackForm.bind(publicMarketingController));

// POST submit feedback with single-use token
router.post('/feedback/:token', publicMarketingController.submitFeedback.bind(publicMarketingController));

// ─── Public Opt-Out Endpoints ────────────────────────────────────────────────
// POST handle STOP webhook (SMS / WhatsApp instant opt-out by phone number)
router.post('/opt-out/webhook', publicMarketingController.handleOptOutWebhook.bind(publicMarketingController));

// GET opt-out confirmation page context
router.get('/opt-out/:token', publicMarketingController.getOptOutForm.bind(publicMarketingController));

// POST execute opt-out via link
router.post('/opt-out/:token', publicMarketingController.submitOptOut.bind(publicMarketingController));

export default router;
