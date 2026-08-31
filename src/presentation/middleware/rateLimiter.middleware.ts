import rateLimit from 'express-rate-limit';
import { CONSTANTS } from '../../config/constants';
import { RateLimitError } from '../../shared/errors';

/**
 * Aggressive rate limiter for authentication endpoints (login, register, forgot-password)
 * to prevent brute-force attacks.
 */
export const authRateLimiter = rateLimit({
  windowMs: CONSTANTS.RATE_LIMITS.AUTH.windowMs,
  max: CONSTANTS.RATE_LIMITS.AUTH.max,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(
      new RateLimitError(
        'Too many authentication attempts from this IP. Please try again in 15 minutes.',
      ),
    );
  },
  skip: () => process.env.NODE_ENV === 'test', // Skip in automated tests
});
