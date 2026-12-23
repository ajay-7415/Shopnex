import type { CorsOptions } from 'cors';
import { AuthorizationError } from '../../shared/errors';

/**
 * Builds the CORS policy from the CORS_ORIGIN list and the optional frontend URL.
 *
 * - A `*` entry allows any origin but turns credentials off, because browsers
 *   must never send cookies or Authorization headers to a wildcard policy.
 * - A disallowed origin gets a clean 403 instead of an unhandled error (500).
 */
export function buildCorsOptions(corsOrigin: string, frontendUrl?: string): CorsOptions {
  const allowedOrigins = corsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (frontendUrl && !allowedOrigins.includes(frontendUrl)) {
    allowedOrigins.push(frontendUrl);
  }

  const shared: CorsOptions = {
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'Idempotency-Key'],
    exposedHeaders: ['X-Request-Id', 'RateLimit', 'RateLimit-Policy', 'Retry-After'],
  };

  if (allowedOrigins.includes('*')) {
    return { ...shared, origin: '*', credentials: false };
  }

  return {
    ...shared,
    credentials: true,
    origin: (origin, callback) => {
      // Requests without an Origin header come from servers, mobile apps or curl.
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new AuthorizationError('Origin not allowed by CORS policy'));
    },
  };
}
