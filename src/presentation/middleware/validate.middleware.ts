import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';
import { ValidationError } from '../../shared/errors';

export const requestSchemas = new WeakMap<object, ZodSchema>();

/**
 * Higher-order middleware to validate incoming request data (body, params, query) using Zod schemas.
 * Throws a formatted ValidationError caught by the global error handler.
 */
export function validate(schema: ZodSchema) {
  const middleware = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params,
      });
      if (validated && typeof validated === 'object' && 'body' in validated) {
        req.body = validated.body;
      }
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const formattedErrors = error.issues.map((issue) => ({
          field: issue.path.slice(1).join('.') || issue.path.join('.'),
          message: issue.message,
        }));
        next(new ValidationError('Validation failed', formattedErrors));
      } else {
        next(error);
      }
    }
  };
  requestSchemas.set(middleware, schema);
  return middleware;
}
