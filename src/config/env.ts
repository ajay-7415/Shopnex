import 'reflect-metadata';
import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

/**
 * Environment configuration schema.
 * Validates all required environment variables at startup using Zod.
 * Fails fast if any required variable is missing or invalid.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production', 'test']).default('development'),

  // Server
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default('0.0.0.0'),

  // MongoDB
  MONGODB_URI: z.string().url().default('mongodb://localhost:27017/shopnex'),

  // Connections each instance may open. A transaction holds one until it ends.
  MONGODB_MAX_POOL_SIZE: z.coerce.number().int().min(2).max(500).default(10),

  // JWT
  // HS256 needs at least 32 bytes of random key material. Generate one with
  // `openssl rand -base64 48`.
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRY: z.string().default('15m'),
  JWT_REFRESH_EXPIRY: z.string().default('7d'),

  // Redis
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().default(6379),
  REDIS_PASSWORD: z.string().optional().default(''),
  // Managed Redis endpoints require TLS; leave false for a local container.
  REDIS_TLS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),

  // Stripe
  STRIPE_SECRET_KEY: z.string().default(''),
  STRIPE_WEBHOOK_SECRET: z.string().default(''),

  // Email (SMTP)
  SMTP_HOST: z.string().default('smtp.mailtrap.io'),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  EMAIL_FROM: z.string().email().default('noreply@shopnex.com'),

  // Cloudinary
  CLOUDINARY_CLOUD_NAME: z.string().default(''),
  CLOUDINARY_API_KEY: z.string().default(''),
  CLOUDINARY_API_SECRET: z.string().default(''),

  // Rate Limiting
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().default(100),
  // Set true when the API runs behind a load balancer or reverse proxy so
  // express-rate-limit keys on the real client IP from X-Forwarded-For.
  TRUST_PROXY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),

  // Orders
  // Minutes an online order may stay unpaid before it is cancelled and its stock
  // returns to sale. 0 keeps unpaid orders until someone cancels them.
  UNPAID_ORDER_TTL_MINUTES: z.coerce.number().int().min(0).default(0),

  // Minutes between comparisons of payments with Stripe. 0 turns them off.
  PAYMENT_RECONCILIATION_INTERVAL_MINUTES: z.coerce.number().int().min(0).max(10_080).default(0),
  // How far back each comparison looks. Stripe repeats a failed webhook for up to 3 days.
  PAYMENT_RECONCILIATION_LOOKBACK_HOURS: z.coerce.number().int().min(1).max(720).default(72),

  // Require a confirmed email address before checkout.
  REQUIRE_VERIFIED_EMAIL: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),

  // Staff audit trail retention, in days
  AUDIT_RETENTION_DAYS: z.coerce.number().int().min(30).max(3650).default(365),

  // Background jobs
  JOB_WORKER_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  JOB_POLL_INTERVAL_MS: z.coerce.number().int().min(100).default(1000),
  JOB_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(4),

  // Metrics for Prometheus at /metrics. Off unless a token is set; scrapers send it as a
  // bearer token.
  METRICS_TOKEN: z
    .string()
    .refine((token) => token === '' || token.length >= 16, 'must be at least 16 characters')
    .default(''),

  // Logging
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  // CORS
  CORS_ORIGIN: z.string().default('http://localhost:3000'),

  // App
  APP_NAME: z.string().default('ShopNex API'),
  APP_URL: z.string().url().default('http://localhost:3000'),
  FRONTEND_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().url().optional(),
  ),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Parse and validate environment variables.
 * Throws a descriptive error if validation fails.
 */
function loadEnv(): Env {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const formatted = result.error.format();
    const errors = Object.entries(formatted)
      .filter(([key]) => key !== '_errors')
      .map(([key, value]) => {
        const msgs = (value as { _errors: string[] })._errors;
        return `  ${key}: ${msgs.join(', ')}`;
      })
      .join('\n');

    throw new Error(`❌ Environment validation failed:\n${errors}`);
  }

  return result.data;
}

export const env = loadEnv();
