import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { AuthenticationError } from '../../shared/errors';
import { env } from '../../config/env';

interface JwtPayload {
  id: string;
  email: string;
  role: string;
}

/**
 * Middleware that verifies the JWT Bearer token in the Authorization header.
 * Attaches the decoded user payload to `req.user`.
 */
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AuthenticationError('Authentication required. Please provide a Bearer token.'));
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
    req.user = {
      id: decoded.id,
      email: decoded.email,
      role: decoded.role,
    };
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return next(new AuthenticationError('Access token has expired. Please refresh your token.'));
    }
    return next(new AuthenticationError('Invalid authentication token.'));
  }
}
