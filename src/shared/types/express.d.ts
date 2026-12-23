/* eslint-disable @typescript-eslint/no-namespace */

/**
 * Extend Express Request interface to include custom properties.
 */
declare namespace Express {
  interface Request {
    /** Authenticated user payload from JWT */
    user?: {
      id: string;
      email: string;
      firstName: string;
      role: import('../../domain/enums/UserRole').UserRole;
      /** Set by `authenticate` from the stored account. */
      isEmailVerified?: boolean;
      /** Device session the access token belongs to (absent on older tokens). */
      sessionId?: string;
    };
  }
}
