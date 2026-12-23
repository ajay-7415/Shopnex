import { Request, Response } from 'express';
import { authorize } from '../../src/presentation/middleware/rbac.middleware';
import { UserRole } from '../../src/domain/enums/UserRole';
import { AuthorizationError } from '../../src/shared/errors';

describe('authorize middleware', () => {
  const run = (role: UserRole, ...allowed: UserRole[]) => {
    const next = jest.fn();
    authorize(...allowed)(
      { user: { id: 'user-1', email: 'user@example.com', role } } as Request,
      {} as Response,
      next,
    );
    return next.mock.calls[0][0];
  };

  it('gives super admins every admin route', () => {
    expect(run(UserRole.SUPER_ADMIN, UserRole.ADMIN)).toBeUndefined();
  });

  it('keeps super admin routes closed to admins', () => {
    expect(run(UserRole.ADMIN, UserRole.SUPER_ADMIN)).toBeInstanceOf(AuthorizationError);
  });

  it.each([UserRole.CUSTOMER, UserRole.SELLER])('rejects %s from admin routes', (role) => {
    expect(run(role, UserRole.ADMIN, UserRole.SUPER_ADMIN)).toBeInstanceOf(AuthorizationError);
  });
});
