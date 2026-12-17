import { Request, Response, NextFunction } from 'express';
import { AppError, ConflictError, ValidationError } from './AppError';
import { logger } from '../logger/Logger';
import { env } from '../../config/env';

type DatabaseError = Error & { code?: number; name?: string };

/**
 * Translates common MongoDB/Mongoose errors into operational AppErrors so
 * clients receive 4xx responses instead of a generic 500.
 */
export function normalizeDatabaseError(error: DatabaseError): Error {
  if (error.code === 11000) {
    return new ConflictError('A resource with these values already exists');
  }
  if (error.name === 'CastError') {
    return new ValidationError('Invalid identifier provided');
  }
  if (error.name === 'ValidationError' && !(error instanceof ValidationError)) {
    return new ValidationError('Invalid data provided');
  }
  return error;
}

const bodyErrors = new Map([
  [400, { message: 'Invalid request body', code: 'INVALID_REQUEST_BODY' }],
  [413, { message: 'Request body is too large', code: 'PAYLOAD_TOO_LARGE' }],
  [415, { message: 'Unsupported request body format', code: 'UNSUPPORTED_MEDIA_TYPE' }],
]);

export function requestBodyErrorHandler(
  error: Error & { status?: number },
  _req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (error.status !== undefined) {
    const response = bodyErrors.get(error.status);
    if (response) {
      next(new AppError(response.message, error.status, response.code));
      return;
    }
  }
  next(error);
}

/**
 * Global error handler middleware.
 * Catches all errors, logs them, and returns a standardized JSON response.
 * Never exposes stack traces or internal errors to the client.
 */
export function errorHandler(error: Error, req: Request, res: Response, _next: NextFunction): void {
  error = normalizeDatabaseError(error);
  const requestId = req.headers['x-request-id'] as string | undefined;

  // Log the error with context
  if (error instanceof AppError && error.isOperational) {
    logger.warn(
      {
        requestId,
        method: req.method,
        path: req.path,
        statusCode: error.statusCode,
        code: error.code,
        message: error.message,
      },
      `Client error: ${error.message}`,
    );
  } else {
    logger.error(
      {
        requestId,
        method: req.method,
        path: req.path,
        error: error.message,
        stack: error.stack,
      },
      `Unhandled error: ${error.message}`,
    );
  }

  // Handle known application errors
  if (error instanceof ValidationError) {
    res.status(error.statusCode).json({
      success: false,
      data: null,
      message: error.message,
      errors: error.errors.map((e) => ({
        field: e.field,
        message: e.message,
        code: 'VALIDATION_ERROR',
      })),
    });
    return;
  }

  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      success: false,
      data: null,
      message: error.message,
      errors: [{ field: null, message: error.message, code: error.code }],
    });
    return;
  }

  // Handle unknown/unexpected errors — never expose internals
  const statusCode = 500;
  const message =
    env.NODE_ENV === 'production'
      ? 'An unexpected error occurred'
      : error.message || 'Internal server error';

  res.status(statusCode).json({
    success: false,
    data: null,
    message,
    errors: [{ field: null, message, code: 'INTERNAL_SERVER_ERROR' }],
  });
}
