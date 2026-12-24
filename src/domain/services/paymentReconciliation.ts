import { IOrder } from '../entities/Order';
import { IPayment } from '../entities/Payment';
import { PaymentMismatchFinding, PaymentMismatchType } from '../entities/PaymentMismatch';
import { OrderStatus } from '../enums/OrderStatus';
import { PaymentStatus } from '../enums/PaymentStatus';

/** One checkout session as Stripe knows it. Amounts are in dollars. */
export interface LedgerPayment {
  sessionId: string;
  orderId: string;
  paymentIntentId: string | null;
  isPaid: boolean;
  amount: number;
  refunded: number;
}

/** What the shop recorded about the payment of one order. */
export interface ShopRecord {
  order: Pick<IOrder, 'orderStatus' | 'paymentStatus'> | null;
  payment: Pick<IPayment, 'status' | 'amount' | 'refundAmount' | 'stripeSessionId'> | null;
}

const isSame = (a: number, b: number) => Math.round(a * 100) === Math.round(b * 100);

function findTypes(stripe: LedgerPayment, { order, payment }: ShopRecord): PaymentMismatchType[] {
  const claimsMoney =
    payment?.status === PaymentStatus.PAID || payment?.status === PaymentStatus.REFUNDED;
  const isRecordedHere = payment?.stripeSessionId === stripe.sessionId;

  if (!stripe.isPaid) {
    return claimsMoney && isRecordedHere ? [PaymentMismatchType.NOT_PAID_IN_STRIPE] : [];
  }

  const isMoneyHeld = !isSame(stripe.amount, stripe.refunded);
  if (!order) return isMoneyHeld ? [PaymentMismatchType.PAID_ORDER_MISSING] : [];

  const types: PaymentMismatchType[] = [];
  if (order.orderStatus === OrderStatus.CANCELLED && isMoneyHeld) {
    types.push(PaymentMismatchType.PAID_ORDER_CANCELLED);
  }
  if (!payment || !claimsMoney) {
    types.push(PaymentMismatchType.PAYMENT_NOT_RECORDED);
  } else if (!isRecordedHere) {
    if (isMoneyHeld) types.push(PaymentMismatchType.DUPLICATE_PAYMENT);
  } else {
    if (!isSame(stripe.amount, payment.amount)) types.push(PaymentMismatchType.AMOUNT_MISMATCH);
    if (!isSame(stripe.refunded, payment.refundAmount ?? 0)) {
      types.push(PaymentMismatchType.REFUND_MISMATCH);
    }
    // A cancelled order keeps the payment status it had, so only live orders must agree.
    if (order.orderStatus !== OrderStatus.CANCELLED && order.paymentStatus !== payment.status) {
      types.push(PaymentMismatchType.ORDER_STATUS_MISMATCH);
    }
  }
  return types;
}

/** Compares one checkout at Stripe with what the shop recorded for its order. */
export function findPaymentMismatches(
  stripe: LedgerPayment,
  shop: ShopRecord,
): PaymentMismatchFinding[] {
  return findTypes(stripe, shop).map((type) => ({
    type,
    stripeSessionId: stripe.sessionId,
    stripePaymentIntentId: stripe.paymentIntentId,
    orderId: stripe.orderId,
    stripeAmount: stripe.isPaid ? stripe.amount : 0,
    stripeRefunded: stripe.refunded,
    shopAmount: shop.payment?.amount ?? null,
    shopRefunded: shop.payment ? (shop.payment.refundAmount ?? 0) : null,
    orderStatus: shop.order?.orderStatus ?? null,
  }));
}
