import { RequestHandler } from 'express';

const PUBLIC_MAX_AGE_SECONDS = 30;

/** The default for the API: responses may belong to one user, so shared caches must not keep them. */
export const privateCache: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'private, no-cache');
  next();
};

/**
 * Lets browsers and CDNs reuse a response briefly. Only for routes that answer
 * every caller alike. Cached copies cannot be recalled, so the short lifetime is
 * what limits how long an old price or stock level is shown. Errors are not cached.
 */
export const publicCache: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', `public, max-age=${PUBLIC_MAX_AGE_SECONDS}`);
  next();
};
