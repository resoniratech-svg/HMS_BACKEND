import { Router } from 'express';
import * as ctrl from './auth.controller';
import { validate } from '../../../middleware/validate';
import {
  loginIpLimiter,
  loginAccountLimiter,
  forgotPasswordIpLimiter,
  forgotPasswordAccountLimiter,
} from '../../../middleware/rateLimits';
import { tenantContext } from '../common/tenantContext';
import { LoginSchema, ForgotPasswordSchema, ChangePasswordSchema, UpdateProfileSchema } from './auth.schemas';

const router = Router();

// Public auth endpoints
router.post('/login', loginIpLimiter, loginAccountLimiter, validate(LoginSchema), ctrl.login);
router.post('/refresh', ctrl.refresh);
router.post('/forgot-password', forgotPasswordIpLimiter, forgotPasswordAccountLimiter, validate(ForgotPasswordSchema), ctrl.forgotPassword);

// Authenticated session endpoints
router.post('/logout', tenantContext, ctrl.logout);
router.post('/logout-all', tenantContext, ctrl.logoutAll);
router.post('/change-password', tenantContext, validate(ChangePasswordSchema), ctrl.changePassword);
router.patch('/change-password', tenantContext, validate(ChangePasswordSchema), ctrl.changePassword);
router.get('/me', tenantContext, ctrl.getMe);
router.patch('/me', tenantContext, validate(UpdateProfileSchema), ctrl.updateMe);

export default router;
