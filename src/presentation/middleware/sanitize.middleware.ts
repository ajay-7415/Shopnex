import { Request, Response, NextFunction } from 'express';
import { ValidationError } from '../../shared/errors';

/** Far more than any real request needs, and too few to exhaust the call stack. */
const MAX_NESTING = 32;

/**
 * Recursively strips MongoDB query injection operators ($ and .) from objects.
 * Compatible with Express 5 without throwing on query getter properties.
 */
function sanitizeObject(obj: unknown, depth = 0): void {
  if (!obj || typeof obj !== 'object') {
    return;
  }
  if (depth > MAX_NESTING) {
    throw new ValidationError('Request body is nested too deeply');
  }

  if (Array.isArray(obj)) {
    for (const item of obj) {
      sanitizeObject(item, depth + 1);
    }
    return;
  }

  const record = obj as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete record[key];
    } else {
      sanitizeObject(record[key], depth + 1);
    }
  }
}

/**
 * Sanitizes req.body and req.params to prevent NoSQL injection.
 */
export function sanitizeMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (!Buffer.isBuffer(req.body) && req.body) {
    sanitizeObject(req.body);
  }
  if (req.params) {
    sanitizeObject(req.params);
  }
  next();
}
