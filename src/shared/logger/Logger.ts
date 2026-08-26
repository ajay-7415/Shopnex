import pino from 'pino';
import { env } from '../../config/env';

/**
 * Structured logger using Pino.
 * Outputs JSON in production, pretty-printed in development.
 * All log entries include timestamp, level, and service name.
 */
export const logger = pino({
  name: env.APP_NAME,
  level: env.LOG_LEVEL,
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
