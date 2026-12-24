import { PaymentReconciliationService } from '../../application/services/PaymentReconciliationService';
import { startPeriodicTask } from './periodicTask';

const MINUTE_MS = 60_000;
const MAX_CHECK_MS = 5 * MINUTE_MS;

/**
 * Compares payments with Stripe once per interval. Every instance asks more often than
 * that, and the first to ask does the work, so a restart or a lost instance skips nothing.
 */
export function startPaymentReconciliation(
  service: Pick<PaymentReconciliationService, 'runScheduled'>,
  intervalMinutes: number,
  lookbackHours: number,
): () => Promise<void> {
  const checkMs = Math.min(intervalMinutes * MINUTE_MS, MAX_CHECK_MS);
  return startPeriodicTask('Payment reconciliation', checkMs, (signal) =>
    service.runScheduled(intervalMinutes, lookbackHours, signal),
  );
}
