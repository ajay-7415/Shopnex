/** Ways in which the shop and Stripe can disagree about one checkout. */
export enum PaymentMismatchType {
  /** Stripe took the money, but the shop has not recorded it. */
  PAYMENT_NOT_RECORDED = 'PAYMENT_NOT_RECORDED',
  /** The order was already paid through another checkout. */
  DUPLICATE_PAYMENT = 'DUPLICATE_PAYMENT',
  /** The order is cancelled, and Stripe still holds money for it. */
  PAID_ORDER_CANCELLED = 'PAID_ORDER_CANCELLED',
  PAID_ORDER_MISSING = 'PAID_ORDER_MISSING',
  /** The shop recorded a payment that Stripe never took. */
  NOT_PAID_IN_STRIPE = 'NOT_PAID_IN_STRIPE',
  AMOUNT_MISMATCH = 'AMOUNT_MISMATCH',
  REFUND_MISMATCH = 'REFUND_MISMATCH',
  /** The payment is recorded, but its order says something else. */
  ORDER_STATUS_MISMATCH = 'ORDER_STATUS_MISMATCH',
}

/** What was found. The type and session identify it, so repeated runs report it once. */
export interface PaymentMismatchFinding {
  type: PaymentMismatchType;
  stripeSessionId: string;
  stripePaymentIntentId: string | null;
  orderId: string;
  stripeAmount: number;
  stripeRefunded: number;
  shopAmount: number | null;
  shopRefunded: number | null;
  orderStatus: string | null;
}

export interface IPaymentMismatch extends PaymentMismatchFinding {
  id: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
  /** Set once a later run no longer finds it. */
  resolvedAt: Date | null;
}

export type ReconciliationStatus = 'RUNNING' | 'COMPLETED' | 'FAILED';

export interface IReconciliationRun {
  id: string;
  trigger: 'schedule' | 'admin';
  status: ReconciliationStatus;
  /** Checkouts created in this period were compared. */
  from: Date;
  to: Date;
  startedAt: Date;
  finishedAt: Date | null;
  /** Checkout sessions and recorded payments compared. */
  checked: number;
  /** Mismatches that were still open at the end. */
  open: number;
  error: string | null;
}
