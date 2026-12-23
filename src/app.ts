import 'reflect-metadata';
import './container';
import express from 'express';
import compression from 'compression';
import helmet from 'helmet';
import cors from 'cors';
import { env, setupSwagger } from './config';
import { CONSTANTS } from './config/constants';
import { AuthorizationError, errorHandler } from './shared/errors';
import { requestBodyErrorHandler } from './shared/errors/errorHandler';
import { privateCache } from './presentation/middleware/cacheControl.middleware';
import { requestIdMiddleware } from './presentation/middleware/requestId.middleware';
import { sanitizeMiddleware } from './presentation/middleware/sanitize.middleware';
import { apiRateLimiter } from './presentation/middleware/rateLimiter.middleware';
import { healthRouter } from './presentation/routes/health.routes';
import { v1Router, v1Routes } from './presentation/routes/v1';
import { logger } from './shared/logger/Logger';

/**
 * Creates and configures the Express application.
 * Separated from server.ts to allow testing without starting the HTTP server.
 */
export function createApp(): express.Application {
  const app = express();

  // Behind a load balancer or reverse proxy, trust the first proxy hop so
  // req.ip and rate limiting key on the real client IP.
  if (env.TRUST_PROXY) {
    app.set('trust proxy', 1);
  }

  // ─── 1. Request tracking (must be first for correlation ID) ────────────────
  app.use(requestIdMiddleware);

  // ─── 2. Security middleware ────────────────────────────────────────────────
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:', 'blob:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'self'"],
        },
      },
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );

  // Smaller bodies take longer to compress than the bytes saved are worth.
  app.use(compression({ threshold: '4kb' }));

  const allowedOrigins = env.CORS_ORIGIN.split(',').map((o) => o.trim());
  if (env.FRONTEND_URL && !allowedOrigins.includes(env.FRONTEND_URL)) {
    allowedOrigins.push(env.FRONTEND_URL);
  }

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(new AuthorizationError('Origin not allowed by CORS policy'));
        }
      },
      // Browsers must not send credentials to an API that accepts every origin.
      credentials: !allowedOrigins.includes('*'),
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'Idempotency-Key'],
    }),
  );

  // ─── 3. Body parsing & NoSQL sanitization ──────────────────────────────────
  app.use(
    `${CONSTANTS.API_PREFIX}/payments/webhook`,
    express.raw({ type: 'application/json', limit: '1mb' }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(requestBodyErrorHandler);
  app.use(sanitizeMiddleware);

  // ─── 4. Request logging ────────────────────────────────────────────────────
  if (env.NODE_ENV !== 'test') {
    app.use((req, res, next) => {
      const start = Date.now();
      res.on('finish', () => {
        const duration = Date.now() - start;
        logger.info(
          {
            requestId: req.headers['x-request-id'],
            method: req.method,
            path: req.path,
            statusCode: res.statusCode,
            duration: `${duration}ms`,
          },
          `${req.method} ${req.path} ${res.statusCode} ${duration}ms`,
        );
      });
      next();
    });
  }

  // ─── 5. Routes & Documentation ───────────────────────────────────────────
  setupSwagger(app, v1Routes);
  app.use(healthRouter);
  app.use(CONSTANTS.API_PREFIX, privateCache, apiRateLimiter, v1Router);

  // ─── 6. 404 handler ────────────────────────────────────────────────────────
  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      data: null,
      message: 'Route not found',
      errors: [{ field: null, message: 'The requested route does not exist', code: 'NOT_FOUND' }],
    });
  });

  // ─── 7. Global error handler ───────────────────────────────────────────────
  app.use(errorHandler);

  return app;
}
