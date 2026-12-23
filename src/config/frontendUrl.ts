import { env } from './env';

/** Builds a link to a page of the storefront. `path` starts with a slash. */
export const frontendUrl = (path: string): string =>
  (env.FRONTEND_URL ?? env.APP_URL).replace(/\/+$/, '') + path;
