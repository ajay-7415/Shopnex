import 'reflect-metadata';
import { once } from 'node:events';

async function bootstrap(): Promise<void> {
  const { env } = await import('./config/env');
  const { logger } = await import('./shared/logger/Logger');
  const { connectDatabase, disconnectDatabase } = await import('./config/database');
  const { container } = await import('./container');
  const { createApp } = await import('./app');
  const { UnpaidOrderExpiryService } =
    await import('./application/services/UnpaidOrderExpiryService');
  const { startUnpaidOrderExpiry } = await import('./infrastructure/jobs/unpaidOrderExpiryJob');
  const { PaymentReconciliationService } =
    await import('./application/services/PaymentReconciliationService');
  const { startPaymentReconciliation } =
    await import('./infrastructure/jobs/paymentReconciliationJob');
  const { JobWorker } = await import('./application/jobs/JobWorker');
  const { EmailJobHandlers } = await import('./application/jobs/EmailJobHandlers');

  let worker: InstanceType<typeof JobWorker> | null = null;

  const closeDependencies = async () => {
    try {
      // Let in-flight jobs finish before the database goes away.
      await worker?.stop();
      await container.dispose();
    } finally {
      await disconnectDatabase();
    }
  };

  try {
    await connectDatabase();
    if (env.METRICS_TOKEN) {
      const { startMetrics } = await import('./infrastructure/metrics/startMetrics');
      startMetrics();
    }

    if (env.JOB_WORKER_ENABLED) {
      worker = container.resolve(EmailJobHandlers).registerOn(
        new JobWorker(container.resolve('IJobStore'), {
          pollIntervalMs: env.JOB_POLL_INTERVAL_MS,
          concurrency: env.JOB_CONCURRENCY,
        }),
      );
      worker.start();
    }

    const server = createApp().listen(env.PORT, env.HOST);
    // Outlive the 60 second idle timeout common to load balancers. Otherwise the server
    // can close a connection just as the balancer reuses it, which clients see as a 502.
    server.keepAliveTimeout = 65_000;
    server.headersTimeout = 66_000;
    await once(server, 'listening');

    logger.info(
      { port: env.PORT, host: env.HOST, env: env.NODE_ENV },
      `${env.APP_NAME} running at http://${env.HOST}:${env.PORT}`,
    );
    logger.info(`API docs: http://${env.HOST}:${env.PORT}/api/docs`);
    logger.info(`Health check: http://${env.HOST}:${env.PORT}/health`);

    const stopOrderExpiry =
      env.UNPAID_ORDER_TTL_MINUTES > 0
        ? startUnpaidOrderExpiry(
            container.resolve(UnpaidOrderExpiryService),
            env.UNPAID_ORDER_TTL_MINUTES,
          )
        : async () => {};
    const stopReconciliation =
      env.PAYMENT_RECONCILIATION_INTERVAL_MINUTES > 0
        ? startPaymentReconciliation(
            container.resolve(PaymentReconciliationService),
            env.PAYMENT_RECONCILIATION_INTERVAL_MINUTES,
            env.PAYMENT_RECONCILIATION_LOOKBACK_HOURS,
          )
        : async () => {};

    let shuttingDown = false;
    const shutdown = async (signal: NodeJS.Signals) => {
      if (shuttingDown) return;
      shuttingDown = true;
      logger.info({ signal }, 'Starting graceful shutdown');

      const timeout = setTimeout(() => {
        logger.fatal('Forced shutdown after timeout');
        process.exit(1);
      }, 10_000);

      // Run alongside the server closing, to leave it the whole time limit.
      const tasksStopped = Promise.all([stopOrderExpiry(), stopReconciliation()]);

      // Connections that finish their last request during shutdown become idle, not closed.
      const closeIdle = setInterval(() => server.closeIdleConnections(), 250);

      try {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => {
            if (error) reject(error);
            else resolve();
          });
        });
      } catch (error) {
        logger.error({ err: error }, 'Failed to close HTTP server');
        process.exitCode = 1;
      } finally {
        clearInterval(closeIdle);
        try {
          await tasksStopped;
          await closeDependencies();
        } catch (error) {
          logger.error({ err: error }, 'Failed to close dependencies');
          process.exitCode = 1;
        } finally {
          clearTimeout(timeout);
        }
      }
    };

    process.on('SIGTERM', () => void shutdown('SIGTERM'));
    process.on('SIGINT', () => void shutdown('SIGINT'));
    process.on('unhandledRejection', (reason) => {
      logger.error({ reason }, 'Unhandled rejection');
    });
    process.on('uncaughtException', (error) => {
      logger.fatal({ err: error }, 'Uncaught exception');
      process.exit(1);
    });
  } catch (error) {
    process.exitCode = 1;
    const message = error instanceof Error ? error.message : String(error);
    logger.fatal({ reason: message }, 'Failed to start server');
    await closeDependencies();
  }
}

void bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
