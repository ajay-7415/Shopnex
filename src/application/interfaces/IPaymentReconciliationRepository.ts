import {
  IPaymentMismatch,
  IReconciliationRun,
  PaymentMismatchFinding,
  PaymentMismatchType,
} from '../../domain/entities/PaymentMismatch';
import { ShopRecord } from '../../domain/services/paymentReconciliation';

/** The checkout session that an order was paid with. */
export interface RecordedCheckout {
  orderId: string;
  sessionId: string;
}

export interface MismatchQuery {
  isOpen: boolean;
  type?: PaymentMismatchType;
  page: number;
  limit: number;
}

export interface IPaymentReconciliationRepository {
  /** One record per order id, in the same order. */
  findShopRecords(orderIds: readonly string[]): Promise<ShopRecord[]>;
  /** Checkouts recorded as paid whose payment was created in the period. */
  findPaidCheckouts(from: Date, to: Date): AsyncIterable<RecordedCheckout>;

  /** Returns false when a run with this id already exists. */
  startRun(run: IReconciliationRun): Promise<boolean>;
  finishRun(
    id: string,
    result: Pick<IReconciliationRun, 'status' | 'finishedAt' | 'checked' | 'open' | 'error'>,
  ): Promise<IReconciliationRun>;
  findLastRun(): Promise<IReconciliationRun | null>;

  /** Opens the mismatches, or marks them as seen again. Returns how many are new. */
  report(findings: readonly PaymentMismatchFinding[], seenAt: Date): Promise<number>;
  findOpenNotSeenSince(
    time: Date,
    limit: number,
    afterId?: string,
  ): Promise<Pick<IPaymentMismatch, 'id' | 'type' | 'stripeSessionId' | 'orderId'>[]>;
  resolve(id: string, resolvedAt: Date): Promise<void>;
  countOpen(): Promise<number>;
  search(query: MismatchQuery): Promise<{ mismatches: IPaymentMismatch[]; total: number }>;
}
