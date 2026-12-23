import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
import { CONSTANTS } from '../../config/constants';
import { RateLimitError } from '../../shared/errors';

/**
 * General rate limiter applied to all API routes to protect the service from
 * abuse and scraping. Uses the global RATE_LIMIT_* environment settings.
 */
export const apiRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(new RateLimitError('Too many requests from this IP. Please try again later.'));
  },
  // Stripe sends every event from a few addresses, and each one must carry a valid
  // signature. Limiting them would leave paid orders unconfirmed on a busy day.
  skip: (req) => process.env.NODE_ENV === 'test' || req.path === '/payments/webhook',
});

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

/** Limits image uploads, which cost storage and hold files in memory. */
export const uploadRateLimiter = rateLimit({
  windowMs: CONSTANTS.RATE_LIMITS.UPLOAD.windowMs,
  max: CONSTANTS.RATE_LIMITS.UPLOAD.max,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(new RateLimitError('Too many uploads from this IP. Please try again in 15 minutes.'));
  },
  skip: () => process.env.NODE_ENV === 'test', // Skip in automated tests
});
