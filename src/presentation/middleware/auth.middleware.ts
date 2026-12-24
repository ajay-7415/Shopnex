import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { container } from 'tsyringe';
import { IUserRepository } from '../../application/interfaces/IUserRepository';
import { ISessionRepository } from '../../application/interfaces/ISessionRepository';
import { AuthenticationError } from '../../shared/errors';
import { env } from '../../config/env';

/**
 * Middleware that verifies the JWT Bearer token in the Authorization header.
 * Attaches the decoded user payload to `req.user`.
 */
export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AuthenticationError('Authentication required. Please provide a Bearer token.'));
  }

  const token = authHeader.split(' ')[1];

  let userId: string;
  let issuedAt: number;
  let sessionId: string | undefined;
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    if (
      typeof decoded === 'string' ||
      typeof decoded.id !== 'string' ||
      typeof decoded.email !== 'string' ||
      typeof decoded.role !== 'string' ||
      (decoded.tokenUse !== undefined && decoded.tokenUse !== 'access')
    ) {
      return next(new AuthenticationError('Invalid access token'));
    }
    userId = decoded.id;
    issuedAt = decoded.iat ?? 0;
    sessionId = typeof decoded.sid === 'string' ? decoded.sid : undefined;
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return next(new AuthenticationError('Access token has expired. Please refresh your token.'));
    }
    return next(new AuthenticationError('Invalid authentication token.'));
  }

  const users = container.resolve<Pick<IUserRepository, 'findById'>>('AccessUserRepository');
  const sessions = container.resolve<Pick<ISessionRepository, 'findById'>>('ISessionRepository');
  const [user, session] = await Promise.all([
    users.findById(userId, 'passwordChangedAt'),
    // Tokens from before device sessions carry no session and are only limited by their expiry.
    sessionId ? sessions.findById(sessionId) : undefined,
  ]);
  if (!user?.isActive) {
    return next(new AuthenticationError('Account is unavailable'));
  }
  if (sessionId && (session?.userId !== userId || session.revokedAt)) {
    return next(new AuthenticationError('This device has been signed out. Please log in again.'));
  }
  // JWT timestamps have one-second resolution, so compare whole seconds.
  if (user.passwordChangedAt && issuedAt < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
    return next(new AuthenticationError('Password has changed. Please log in again.'));
  }
  req.user = {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    role: user.role,
    isEmailVerified: user.isEmailVerified === true,
    ...(sessionId && { sessionId }),
  };
  next();
}
