import { Request, Response, NextFunction } from 'express';
import { AuthorizationError, AuthenticationError } from '../../shared/errors';
import { UserRole, isAdminRole } from '../../domain/enums/UserRole';

/**
 * Middleware for Role-Based Access Control.
 * Ensures the authenticated user has one of the allowed roles. Super admins
 * inherit every route that admits admins.
 */
export function authorize(...allowedRoles: (UserRole | string)[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AuthenticationError('Authentication required'));
    }

    const { role } = req.user;
    const isAllowed =
      allowedRoles.includes(role) || (isAdminRole(role) && allowedRoles.includes(UserRole.ADMIN));
    if (!isAllowed) {
      return next(
        new AuthorizationError(
          `Forbidden. Requires one of the following roles: [${allowedRoles.join(', ')}]`,
        ),
      );
    }

    next();
  };
}
