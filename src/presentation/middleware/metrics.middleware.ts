import { createHash, timingSafeEqual } from 'node:crypto';
import { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { AuthenticationError } from '../../shared/errors';
import { httpDuration, httpRequests } from '../../shared/metrics/metrics';

/** nginx's status for a client that disconnected before the answer was sent. */
const CLIENT_CLOSED_REQUEST = '499';

/**
 * Counts and times requests by route pattern, "/api/v1/orders/:id" and never the id itself.
 * The patterns come from the routers: after an error, Express no longer knows under which
 * prefix a route was mounted.
 */
export function measureRequests(routers: readonly (readonly [string, Router])[]): RequestHandler {
  const patterns = new Map<unknown, string>();
  for (const [prefix, router] of routers) {
    for (const { route } of router.stack) {
      if (route) patterns.set(route, `${prefix}${route.path === '/' ? '' : route.path}`);
    }
  }
  const patternOf = (req: Request): string => {
    const pattern = patterns.get(req.route);
    if (pattern) return pattern;
    // Refused before a route was chosen, as a missing token is on some routers.
    const mount = routers.find(([prefix]) => prefix && req.originalUrl.startsWith(prefix));
    return mount ? `${mount[0]}/*` : 'unmatched';
  };

  return (req, res, next) => {
    const started = performance.now();
    res.once('close', () => {
      const labels = { method: req.method, route: patternOf(req) };
      const status = res.writableFinished ? String(res.statusCode) : CLIENT_CLOSED_REQUEST;
      httpRequests.inc({ ...labels, status });
      httpDuration.observe(labels, (performance.now() - started) / 1000);
    });
    next();
  };
}

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Lets through only callers that send the token, in the way Prometheus sends it. */
export function requireMetricsToken(token: string): RequestHandler {
  const expected = digest(`Bearer ${token}`);
  return (req: Request, _res: Response, next: NextFunction) => {
    const isValid = timingSafeEqual(digest(req.get('authorization') ?? ''), expected);
    next(isValid ? undefined : new AuthenticationError('A valid metrics token is required'));
  };
}
