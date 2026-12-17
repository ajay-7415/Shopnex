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
    next(
      new RateLimitError(
        'Too many requests from this IP. Please try again later.',
      ),
    );
  },
  skip: () => process.env.NODE_ENV === 'test', // Skip in automated tests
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
