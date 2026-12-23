import {
  AppError,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ConflictError,
  RateLimitError,
  ExternalServiceError,
} from '../../../src/shared/errors/AppError';
import { normalizeDatabaseError } from '../../../src/shared/errors/errorHandler';

describe('Error Hierarchy', () => {
  describe('AppError', () => {
    it('should create an error with correct properties', () => {
      const error = new AppError('Test error', 400, 'TEST_ERROR');

      expect(error.message).toBe('Test error');
      expect(error.statusCode).toBe(400);
      expect(error.code).toBe('TEST_ERROR');
      expect(error.isOperational).toBe(true);
      expect(error).toBeInstanceOf(Error);
      expect(error).toBeInstanceOf(AppError);
    });

    it('should support non-operational errors', () => {
      const error = new AppError('Critical', 500, 'CRITICAL', false);

      expect(error.isOperational).toBe(false);
    });
  });

  describe('ValidationError', () => {
    it('should default to 400 with VALIDATION_ERROR code', () => {
      const errors = [{ field: 'email', message: 'Email is required' }];
      const error = new ValidationError('Validation failed', errors);

      expect(error.statusCode).toBe(400);
      expect(error.code).toBe('VALIDATION_ERROR');
      expect(error.errors).toEqual(errors);
    });

    it('should use default message when none provided', () => {
      const error = new ValidationError();

      expect(error.message).toBe('Validation failed');
      expect(error.errors).toEqual([]);
    });
  });

  describe('AuthenticationError', () => {
    it('should default to 401', () => {
      const error = new AuthenticationError();

      expect(error.statusCode).toBe(401);
      expect(error.code).toBe('AUTHENTICATION_ERROR');
      expect(error.message).toBe('Authentication required');
    });

    it('should accept custom message', () => {
      const error = new AuthenticationError('Invalid token');

      expect(error.message).toBe('Invalid token');
    });
  });

  describe('AuthorizationError', () => {
    it('should default to 403', () => {
      const error = new AuthorizationError();

      expect(error.statusCode).toBe(403);
      expect(error.code).toBe('AUTHORIZATION_ERROR');
    });
  });

  describe('NotFoundError', () => {
    it('should default to 404 with resource name', () => {
      const error = new NotFoundError('User');

      expect(error.statusCode).toBe(404);
      expect(error.message).toBe('User not found');
      expect(error.code).toBe('NOT_FOUND');
    });

    it('should use default resource name', () => {
      const error = new NotFoundError();

      expect(error.message).toBe('Resource not found');
    });
  });

  describe('ConflictError', () => {
    it('should default to 409', () => {
      const error = new ConflictError('Email already registered');

      expect(error.statusCode).toBe(409);
      expect(error.code).toBe('CONFLICT');
    });
  });

  describe('RateLimitError', () => {
    it('should default to 429', () => {
      const error = new RateLimitError();

      expect(error.statusCode).toBe(429);
      expect(error.code).toBe('RATE_LIMIT_EXCEEDED');
    });
  });

  it('answers 503 when no database connection becomes free in time', () => {
    const error = new Error('Timed out while checking out a connection from connection pool');
    error.name = 'MongoWaitQueueTimeoutError';

    expect(normalizeDatabaseError(error)).toMatchObject({ statusCode: 503, code: 'SERVICE_BUSY' });
  });

  describe('ExternalServiceError', () => {
    it('should default to 502 and be non-operational', () => {
      const error = new ExternalServiceError('Stripe', 'Connection timeout');

      expect(error.statusCode).toBe(502);
      expect(error.code).toBe('EXTERNAL_SERVICE_ERROR');
      expect(error.isOperational).toBe(false);
      expect(error.message).toBe('Stripe: Connection timeout');
    });
  });
});
