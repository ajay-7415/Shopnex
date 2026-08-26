import 'reflect-metadata';
import { createApp } from './app';
import { env, connectDatabase } from './config';
import { logger } from './shared/logger/Logger';

/**
 * Server entry point.
 * Connects to MongoDB, starts Express, and handles graceful shutdown.
 */
async function bootstrap(): Promise<void> {
  try {
    // Connect to MongoDB
    await connectDatabase();

    // Create Express app
    const app = createApp();

    // Start HTTP server
    const server = app.listen(env.PORT, env.HOST, () => {
      logger.info(
        {
          port: env.PORT,
          host: env.HOST,
          env: env.NODE_ENV,
        },
        `🚀 ${env.APP_NAME} running at http://${env.HOST}:${env.PORT}`,
      );
      logger.info(`📚 API docs: http://${env.HOST}:${env.PORT}/api/docs`);
      logger.info(`❤️  Health check: http://${env.HOST}:${env.PORT}/health`);
    });

    // ─── Graceful shutdown ─────────────────────────────────────────────────
    const shutdown = async (signal: string) => {
      logger.info(`${signal} received. Starting graceful shutdown...`);

      server.close(async () => {
        logger.info('HTTP server closed');

        // Close database connection
        const { disconnectDatabase } = await import('./config/database');
        await disconnectDatabase();

        logger.info('All connections closed. Exiting.');
        process.exit(0);
      });

      // Force shutdown after 10 seconds
      setTimeout(() => {
        logger.error('Forced shutdown after timeout');
        process.exit(1);
      }, 10000);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

    // Handle unhandled rejections and uncaught exceptions
    process.on('unhandledRejection', (reason) => {
      logger.error({ reason }, 'Unhandled Rejection');
    });

    process.on('uncaughtException', (error) => {
      logger.fatal({ error }, 'Uncaught Exception — shutting down');
      process.exit(1);
    });
  } catch (error) {
    logger.fatal({ error }, 'Failed to start server');
    process.exit(1);
  }
}

bootstrap();
