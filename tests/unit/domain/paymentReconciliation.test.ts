import { PaymentMismatchType as Type } from '../../../src/domain/entities/PaymentMismatch';
import { OrderStatus } from '../../../src/domain/enums/OrderStatus';
import { PaymentStatus } from '../../../src/domain/enums/PaymentStatus';
import {
  findPaymentMismatches,
  LedgerPayment,
  ShopRecord,
} from '../../../src/domain/services/paymentReconciliation';

const { PROCESSING, CANCELLED } = OrderStatus;
const { PENDING, FAILED, PAID, REFUNDED } = PaymentStatus;

describe('findPaymentMismatches', () => {
  const stripe = (changes: Partial<LedgerPayment> = {}): LedgerPayment => ({
    sessionId: 'cs_1',
    orderId: 'order-1',
    paymentIntentId: 'pi_1',
    isPaid: true,
    amount: 50,
    refunded: 0,
    ...changes,
  });
  const shop = (
    order: Partial<NonNullable<ShopRecord['order']>> = {},
    payment: Partial<NonNullable<ShopRecord['payment']>> = {},
  ): ShopRecord => ({
    order: { orderStatus: PROCESSING, paymentStatus: PAID, ...order },
    payment: { status: PAID, amount: 50, refundAmount: null, stripeSessionId: 'cs_1', ...payment },
  });
  const nothing: ShopRecord = { order: null, payment: null };

  it.each<[string, LedgerPayment, ShopRecord]>([
    ['a paid order', stripe(), shop()],
    ['a partial refund', stripe({ refunded: 12.3 }), shop({}, { refundAmount: 12.3 })],
    [
      'a full refund of a cancelled order',
      stripe({ refunded: 50 }),
      shop({ orderStatus: CANCELLED }, { status: REFUNDED, refundAmount: 50 }),
    ],
    [
      'a checkout nobody paid',
      stripe({ isPaid: false }),
      shop({ paymentStatus: PENDING }, { status: PENDING }),
    ],
    [
      'an unpaid checkout of an order paid through another one',
      stripe({ isPaid: false, sessionId: 'cs_0' }),
      shop(),
    ],
    ['a second payment that was given back', stripe({ sessionId: 'cs_2', refunded: 50 }), shop()],
    ['a refunded payment of a deleted order', stripe({ refunded: 50 }), nothing],
  ])('accepts %s', (_name, ledger, record) => {
    expect(findPaymentMismatches(ledger, record)).toEqual([]);
  });

  it.each<[string, LedgerPayment, ShopRecord, Type[]]>([
    [
      'a payment whose webhook never arrived',
      stripe(),
      shop({ paymentStatus: PENDING }, { status: PENDING }),
      [Type.PAYMENT_NOT_RECORDED],
    ],
    [
      'a payment that arrived after the order was cancelled',
      stripe(),
      shop({ orderStatus: CANCELLED, paymentStatus: FAILED }, { status: FAILED }),
      [Type.PAID_ORDER_CANCELLED, Type.PAYMENT_NOT_RECORDED],
    ],
    [
      'a cancelled order that was refunded only in part',
      stripe({ refunded: 20 }),
      shop({ orderStatus: CANCELLED }, { refundAmount: 20 }),
      [Type.PAID_ORDER_CANCELLED],
    ],
    ['a second payment', stripe({ sessionId: 'cs_2' }), shop(), [Type.DUPLICATE_PAYMENT]],
    ['a payment for an unknown order', stripe(), nothing, [Type.PAID_ORDER_MISSING]],
    ['a payment Stripe never took', stripe({ isPaid: false }), shop(), [Type.NOT_PAID_IN_STRIPE]],
    ['another amount', stripe({ amount: 49.99 }), shop(), [Type.AMOUNT_MISMATCH]],
    ['a refund the shop does not know', stripe({ refunded: 5 }), shop(), [Type.REFUND_MISMATCH]],
    [
      'an order that does not follow its payment',
      stripe(),
      shop({ paymentStatus: PENDING }),
      [Type.ORDER_STATUS_MISMATCH],
    ],
  ])('reports %s', (_name, ledger, record, types) => {
    expect(findPaymentMismatches(ledger, record).map(({ type }) => type)).toEqual(types);
  });

  it('shows both sides of a mismatch', () => {
    const [mismatch] = findPaymentMismatches(stripe({ refunded: 5 }), shop());
    expect(mismatch).toEqual({
      type: Type.REFUND_MISMATCH,
      stripeSessionId: 'cs_1',
      stripePaymentIntentId: 'pi_1',
      orderId: 'order-1',
      stripeAmount: 50,
      stripeRefunded: 5,
      shopAmount: 50,
      shopRefunded: 0,
      orderStatus: PROCESSING,
    });
  });
});
