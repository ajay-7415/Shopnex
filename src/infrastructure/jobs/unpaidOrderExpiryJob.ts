import { UnpaidOrderExpiryService } from '../../application/services/UnpaidOrderExpiryService';
import { logger } from '../../shared/logger/Logger';

const MINUTE_MS = 60_000;
const MAX_INTERVAL_MS = 5 * MINUTE_MS;

/**
 * Checks for expired orders at least every five minutes. Safe to run on every
 * instance: each cancellation re-reads the order in its own transaction.
 * Returns a function that stops the job and waits for the order in progress.
 */
export function startUnpaidOrderExpiry(
  service: Pick<UnpaidOrderExpiryService, 'cancelOrdersPlacedBefore'>,
  ttlMinutes: number,
): () => Promise<void> {
  const ttlMs = ttlMinutes * MINUTE_MS;
  const stop = new AbortController();
  let running: Promise<void> | undefined;

  const timer = setInterval(
    () => {
      running ??= service
        .cancelOrdersPlacedBefore(new Date(Date.now() - ttlMs), stop.signal)
        .then(() => undefined)
        .catch((err: unknown) => logger.error({ err }, 'Unpaid order expiry failed'))
        .finally(() => {
          running = undefined;
        });
    },
    Math.min(ttlMs, MAX_INTERVAL_MS),
  );
  timer.unref();

  return async () => {
    clearInterval(timer);
    stop.abort();
    await running;
  };
}
