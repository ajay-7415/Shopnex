import { env } from './env';

/** Builds a link to a page of the storefront. `path` starts with a slash. */
export const frontendUrl = (path: string): string =>
  (env.FRONTEND_URL ?? env.APP_URL).replace(/\/+$/, '') + path;

/**
 * Whether a link leads to the storefront or another web app that may call this API.
 * A `*` in CORS_ORIGIN lets any site read public data, but does not make it one of ours.
 */
export function isTrustedUrl(url: string): boolean {
  const { protocol, origin } = new URL(url);
  // Other schemes all share the origin "null", so they cannot be told apart.
  if (protocol !== 'https:' && protocol !== 'http:') return false;

  return [env.FRONTEND_URL, env.APP_URL, ...env.CORS_ORIGIN.split(',')].some(
    (entry) => !!entry && URL.canParse(entry) && new URL(entry).origin === origin,
  );
}
