import pino from 'pino';
import { env } from '../../config/env';

const SENSITIVE_FIELDS = [
  'password',
  'currentPassword',
  'newPassword',
  'token',
  'accessToken',
  'refreshToken',
  'authorization',
  'cookie',
  'apiKey',
  'secret',
  'passwordResetToken',
  'emailVerificationToken',
  'resetToken',
  'verificationToken',
  'card',
  'cardNumber',
  'cvc',
];

/**
 * Paths that must never reach log output, even if a whole request, user or
 * payment object is logged by mistake.
 */
export const REDACT_PATHS = [
  'res.headers["set-cookie"]',
  ...SENSITIVE_FIELDS.flatMap((field) => [field, `*.${field}`, `*.*.${field}`]),
];

/**
 * Structured logger using Pino.
 * Outputs JSON in production, pretty-printed in development.
 * All log entries include timestamp, level, and service name.
 */
export const logger = pino({
  name: env.APP_NAME,
  level: env.LOG_LEVEL,
  redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level: (label) => ({ level: label }),
    bindings: (bindings) => ({
      pid: bindings.pid,
      host: bindings.hostname,
      service: env.APP_NAME,
    }),
  },
  ...(env.NODE_ENV === 'development' && {
    transport: {
      target: 'pino-pretty',
      options: {
        colorize: true,
        translateTime: 'SYS:standard',
        ignore: 'pid,hostname',
      },
    },
  }),
});

/**
 * Creates a child logger with additional context.
 * Useful for adding requestId, userId, or module name.
 */
export function createChildLogger(context: Record<string, unknown>) {
  return logger.child(context);
}
