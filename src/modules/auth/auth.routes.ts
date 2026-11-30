import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../middleware/authenticate';
import { validate } from '../../middleware/validate';
import {
  loginIpLimiter,
  loginAccountLimiter,
  forgotPasswordIpLimiter,
  forgotPasswordAccountLimiter,
} from '../../middleware/rateLimits';
import {
  LoginSchema,
  ForgotPasswordSchema,
  ChangePasswordSchema,
  UpdateProfileSchema,
} from './auth.schemas';
import * as controller from './auth.controller';

const router = Router();

// Public routes
router.post('/login', loginIpLimiter, loginAccountLimiter, validate(LoginSchema), controller.loginController);
router.post('/refresh', controller.refreshController);
router.post('/forgot-password', forgotPasswordIpLimiter, forgotPasswordAccountLimiter, validate(ForgotPasswordSchema), controller.forgotPasswordController);

// Protected routes — must be authenticated
router.post('/logout', authenticate, controller.logoutController);
router.post('/logout-all', authenticate, requirePasswordChanged, controller.logoutAllController);

// change-password, GET /me and /logout are allowed while a password change is pending
router.post('/change-password', authenticate, validate(ChangePasswordSchema), controller.changePasswordController);
router.get('/me', authenticate, controller.getMeController);
router.patch('/me', authenticate, requirePasswordChanged, validate(UpdateProfileSchema), controller.updateMeController);

export default router;
