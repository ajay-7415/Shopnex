import { Router } from 'express';
import { container } from 'tsyringe';
import { AuthController } from '../../controllers/AuthController';
import { validate } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { accountRateLimiter, authRateLimiter } from '../../middleware/rateLimiter.middleware';
import {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  verifyEmailSchema,
  sessionIdSchema,
} from '../../validators/auth.validator';
import { asyncHandler } from '../../../shared/utils';

const authRouter = Router();

const getController = () => container.resolve(AuthController);

// Public routes
authRouter.post(
  '/register',
  authRateLimiter,
  validate(registerSchema),
  asyncHandler((req, res) => getController().register(req, res)),
);

authRouter.post(
  '/login',
  authRateLimiter,
  validate(loginSchema),
  asyncHandler((req, res) => getController().login(req, res)),
);

authRouter.post(
  '/refresh',
  authRateLimiter,
  validate(refreshTokenSchema),
  asyncHandler((req, res) => getController().refreshToken(req, res)),
);

authRouter.post(
  '/forgot-password',
  authRateLimiter,
  validate(forgotPasswordSchema),
  asyncHandler((req, res) => getController().forgotPassword(req, res)),
);

authRouter.post(
  '/reset-password',
  authRateLimiter,
  validate(resetPasswordSchema),
  asyncHandler((req, res) => getController().resetPassword(req, res)),
);

authRouter.post(
  '/verify-email',
  authRateLimiter,
  validate(verifyEmailSchema),
  asyncHandler((req, res) => getController().verifyEmail(req, res)),
);

// Protected routes
authRouter.get(
  '/me',
  authenticate,
  asyncHandler((req, res) => getController().getMe(req, res)),
);

authRouter.post(
  '/logout',
  authenticate,
  asyncHandler((req, res) => getController().logout(req, res)),
);

authRouter.post(
  '/change-password',
  authRateLimiter,
  authenticate,
  accountRateLimiter,
  validate(changePasswordSchema),
  asyncHandler((req, res) => getController().changePassword(req, res)),
);

authRouter.post(
  '/resend-verification',
  authenticate,
  accountRateLimiter,
  asyncHandler((req, res) => getController().resendEmailVerification(req, res)),
);

authRouter.post(
  '/logout-all',
  authenticate,
  asyncHandler((req, res) => getController().logoutAll(req, res)),
);

authRouter.get(
  '/sessions',
  authenticate,
  asyncHandler((req, res) => getController().listSessions(req, res)),
);

authRouter.delete(
  '/sessions/:id',
  authenticate,
  validate(sessionIdSchema),
  asyncHandler((req, res) => getController().revokeSession(req, res)),
);

export { authRouter };
