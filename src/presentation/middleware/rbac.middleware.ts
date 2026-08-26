import { Request, Response, NextFunction } from 'express';
import { AuthorizationError, AuthenticationError } from '../../shared/errors';
import { UserRole } from '../../domain/enums/UserRole';

/**
 * Middleware for Role-Based Access Control.
 * Ensures the authenticated user has one of the allowed roles.
 */
export function authorize(...allowedRoles: (UserRole | string)[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AuthenticationError('Authentication required'));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AuthorizationError(
          `Forbidden. Requires one of the following roles: [${allowedRoles.join(', ')}]`,
        ),
      );
    }

    next();
  };
}
