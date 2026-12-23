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

  // JWT
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_ACCESS_EXPIRY: z.string().default('15m'),
  JWT_REFRESH_EXPIRY: z.string().default('7d'),

  // Redis
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().default(6379),
  REDIS_PASSWORD: z.string().optional().default(''),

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

const envSchemaWithRules = envSchema.superRefine((value, context) => {
  const isDeployed = value.NODE_ENV === 'production' || value.NODE_ENV === 'staging';
  if (isDeployed && value.JWT_SECRET.length < 32) {
    context.addIssue({
      code: 'custom',
      path: ['JWT_SECRET'],
      // HS256 is only as strong as its key. A shorter one can be guessed offline from any token.
      message: 'JWT_SECRET must be at least 32 characters in production and staging',
    });
  }
});

export type Env = z.infer<typeof envSchema>;

/**
 * Parse and validate environment variables.
 * Throws a descriptive error if validation fails.
 */
function loadEnv(): Env {
  const result = envSchemaWithRules.safeParse(process.env);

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
