import { UnpaidOrderExpiryService } from '../../application/services/UnpaidOrderExpiryService';
import { startPeriodicTask } from './periodicTask';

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
  return startPeriodicTask('Unpaid order expiry', Math.min(ttlMs, MAX_INTERVAL_MS), (signal) =>
    service.cancelOrdersPlacedBefore(new Date(Date.now() - ttlMs), signal),
  );
}
