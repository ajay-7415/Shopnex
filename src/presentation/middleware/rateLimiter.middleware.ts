import type { Request } from 'express';
import rateLimit, { ipKeyGenerator, type RateLimitRequestHandler } from 'express-rate-limit';
import { env } from '../../config/env';
import { CONSTANTS } from '../../config/constants';
import { RateLimitError } from '../../shared/errors';
import { SharedRateLimitStore } from './sharedRateLimitStore';

export type RateLimitKey = 'ip' | 'user';

export interface RateLimiterOptions {
  /** Identifies the limit in the shared counter. Limiters with the same name share their counts. */
  name: string;
  /** Length of the counting window in milliseconds. */
  windowMs: number;
  /** Requests allowed per key inside one window. */
  max: number;
  /** Message returned in the 429 error body. */
  message: string;
  /**
   * What the bucket is keyed on. `user` keys on the authenticated user id and
   * falls back to the client IP, so it must run after `authenticate`.
   */
  keyBy?: RateLimitKey;
  /** Skip counting in the automated test environment. Defaults to true. */
  skipInTest?: boolean;
  /** Requests that never count towards this limit. */
  skip?: (req: Request) => boolean;
}

/**
 * Builds the bucket key for a request. User-keyed limiters stop one account
 * from rotating IPs, and stop many customers behind one NAT from sharing a bucket.
 */
export function rateLimitKey(req: Request, keyBy: RateLimitKey): string {
  if (keyBy === 'user' && req.user?.id) {
    return `user:${req.user.id}`;
  }
  return `ip:${ipKeyGenerator(req.ip ?? 'unknown')}`;
}

/**
 * Factory for every limiter in the API, so all of them share headers,
 * error shape and test behaviour.
 */
export function createRateLimiter(options: RateLimiterOptions): RateLimitRequestHandler {
  const keyBy = options.keyBy ?? 'ip';
  const skipInTest = options.skipInTest ?? true;

  return rateLimit({
    windowMs: options.windowMs,
    limit: options.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: new SharedRateLimitStore(options.name),
    keyGenerator: (req) => rateLimitKey(req, keyBy),
    handler: (_req, _res, next) => {
      next(new RateLimitError(options.message));
    },
    skip: (req) =>
      (skipInTest && process.env.NODE_ENV === 'test') || (options.skip?.(req) ?? false),
  });
}

/**
 * General rate limiter applied to all API routes to protect the service from
 * abuse and scraping. Uses the global RATE_LIMIT_* environment settings.
 */
export const apiRateLimiter = createRateLimiter({
  name: 'api',
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX_REQUESTS,
  message: 'Too many requests from this IP. Please try again later.',
  // Stripe sends every event from a few addresses. The webhook has its own, higher limit.
  skip: (req) => req.path === '/payments/webhook',
});

/**
 * Aggressive rate limiter for public authentication endpoints (login, register,
 * refresh, forgot-password, reset-password) to prevent brute-force attacks.
 */
export const authRateLimiter = createRateLimiter({
  name: 'auth',
  windowMs: CONSTANTS.RATE_LIMITS.AUTH.windowMs,
  max: CONSTANTS.RATE_LIMITS.AUTH.max,
  message: 'Too many authentication attempts from this IP. Please try again in 15 minutes.',
});

/**
 * Per-account limiter for sensitive actions by a signed-in user, such as
 * changing a password. Keyed on the user so a stolen token can't be used to
 * brute-force the current password from many IPs.
 */
export const accountRateLimiter = createRateLimiter({
  name: 'account',
  windowMs: CONSTANTS.RATE_LIMITS.ACCOUNT.windowMs,
  max: CONSTANTS.RATE_LIMITS.ACCOUNT.max,
  message: 'Too many attempts for this account. Please try again later.',
  keyBy: 'user',
});

/**
 * Per-account limiter for creating checkout sessions, so one customer can't
 * flood the payment provider with sessions.
 */
export const paymentRateLimiter = createRateLimiter({
  name: 'payment',
  windowMs: CONSTANTS.RATE_LIMITS.PAYMENT.windowMs,
  max: CONSTANTS.RATE_LIMITS.PAYMENT.max,
  message: 'Too many payment attempts. Please try again later.',
  keyBy: 'user',
});

/**
 * Generous IP limiter for the payment provider's webhook. Signature checks
 * still run on every request; this only caps floods of unsigned traffic.
 */
export const webhookRateLimiter = createRateLimiter({
  name: 'webhook',
  windowMs: CONSTANTS.RATE_LIMITS.WEBHOOK.windowMs,
  max: CONSTANTS.RATE_LIMITS.WEBHOOK.max,
  message: 'Too many webhook requests.',
});

/**
 * Per-account limiter for image uploads.
 */
export const uploadRateLimiter = createRateLimiter({
  name: 'upload',
  windowMs: CONSTANTS.RATE_LIMITS.UPLOAD.windowMs,
  max: CONSTANTS.RATE_LIMITS.UPLOAD.max,
  message: 'Too many uploads. Please try again later.',
  keyBy: 'user',
});
