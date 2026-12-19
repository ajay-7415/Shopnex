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
      role: string;
      /** Set by `authenticate` from the stored account. */
      isEmailVerified?: boolean;
    };
  }
}
