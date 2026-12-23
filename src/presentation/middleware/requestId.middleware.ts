import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';

/** Keeps caller-supplied ids short and plain, because every log line repeats them. */
const VALID_REQUEST_ID = /^[\w.:-]{1,128}$/;

/**
 * Attaches a unique request ID to every incoming request.
 * Uses the X-Request-Id header if provided, otherwise generates a new UUID v4.
 * Enables distributed tracing and log correlation across microservices and logs.
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const provided = req.get('x-request-id');
  const requestId = provided && VALID_REQUEST_ID.test(provided) ? provided : randomUUID();
  req.headers['x-request-id'] = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}
