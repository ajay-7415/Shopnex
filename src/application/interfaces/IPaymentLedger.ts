import { LedgerPayment } from '../../domain/services/paymentReconciliation';

export interface LedgerPaymentDetails extends LedgerPayment {
  /** When it was paid or last refunded. Null while it is unpaid. */
  changedAt: Date | null;
}

/** The payment provider's own records. It can only be read, so checking never moves money. */
export interface IPaymentLedger {
  /** Checkouts of this shop created in the period, in pages. */
  listCreatedBetween(from: Date, to: Date, signal?: AbortSignal): AsyncIterable<LedgerPayment[]>;
  find(sessionId: string, signal?: AbortSignal): Promise<LedgerPaymentDetails | null>;
}
