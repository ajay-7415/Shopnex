import { Request, Response, NextFunction } from 'express';

/**
 * Recursively strips MongoDB query injection operators ($ and .) from objects.
 * Compatible with Express 5 without throwing on query getter properties.
 */
function sanitizeObject(obj: unknown): void {
  if (!obj || typeof obj !== 'object') {
    return;
  }

  if (Array.isArray(obj)) {
    for (const item of obj) {
      sanitizeObject(item);
    }
    return;
  }

  const record = obj as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete record[key];
    } else if (typeof record[key] === 'object' && record[key] !== null) {
      sanitizeObject(record[key]);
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
