/**
 * User roles supported by the system.
 * Used for Role-Based Access Control (RBAC).
 */
export enum UserRole {
  CUSTOMER = 'customer',
  SELLER = 'seller',
  ADMIN = 'admin',
  SUPER_ADMIN = 'super_admin',
}

/** Super admins hold every admin permission in addition to their own. */
export function isAdminRole(role: UserRole | string): boolean {
  return role === UserRole.ADMIN || role === UserRole.SUPER_ADMIN;
}
