import { NextFunction, Request, Response } from 'express';
import { env } from '../../config/env';
import { AppError, AuthenticationError } from '../../shared/errors';

export class EmailNotVerifiedError extends AppError {
  constructor() {
    super('Please confirm your email address before placing an order', 403, 'EMAIL_NOT_VERIFIED');
  }
}

/**
 * Blocks unverified accounts from money-moving actions when
 * REQUIRE_VERIFIED_EMAIL is on. Must run after `authenticate`.
 */
export function requireVerifiedEmail(isEnabled: () => boolean = () => env.REQUIRE_VERIFIED_EMAIL) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!isEnabled()) return next();
    if (!req.user) return next(new AuthenticationError());
    if (req.user.isEmailVerified !== true) return next(new EmailNotVerifiedError());
    next();
  };
}
