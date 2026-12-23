import { OrderStatus } from '../../src/domain/enums/OrderStatus';
import { PaymentMethod } from '../../src/domain/enums/PaymentMethod';
import { PaymentStatus } from '../../src/domain/enums/PaymentStatus';
import { ReturnStatus } from '../../src/domain/entities/ReturnRequest';
import { CouponModel, ICouponDocument } from '../../src/infrastructure/database/models/CouponModel';
import { IOrderDocument, OrderModel } from '../../src/infrastructure/database/models/OrderModel';
import {
  IPaymentDocument,
  PaymentModel,
} from '../../src/infrastructure/database/models/PaymentModel';
import {
  IProductDocument,
  ProductModel,
} from '../../src/infrastructure/database/models/ProductModel';
import {
  IReturnRequestDocument,
  ReturnRequestModel,
} from '../../src/infrastructure/database/models/ReturnRequestModel';
import { IJobDocument, JobModel } from '../../src/infrastructure/jobs/JobModel';
import { FakeStripe } from './FakeStripe';

export interface Violation {
  rule: string;
  detail: string;
}

/** Everything the shop stored, read straight from MongoDB. */
export interface StoredState {
  products: IProductDocument[];
  coupons: ICouponDocument[];
  orders: IOrderDocument[];
  payments: IPaymentDocument[];
  returns: IReturnRequestDocument[];
  jobs: IJobDocument[];
}

/** What the simulation knows independently of the shop. */
export interface Expectations {
  /** Stock before the first order, by `stockKey`. */
  initialStock: ReadonlyMap<string, number>;
  /** Cents that staff refunded outside the returns process, by order id. */
  staffRefunds: ReadonlyMap<string, number>;
  /** Carts that were submitted until the shop gave a definite answer, by customer. */
  submittedCarts: ReadonlyMap<string, number>;
  /** Orders that reconciliation reported, so a person already knows about them. */
  reportedOrders: ReadonlySet<string>;
}

export const stockKey = (productId: unknown, variantId?: unknown) =>
  `${String(productId)}/${variantId ? String(variantId) : '-'}`;

const cents = (amount: number | null | undefined) => Math.round((amount ?? 0) * 100);

export async function readStoredState(): Promise<StoredState> {
  const [products, coupons, orders, payments, returns, jobs] = await Promise.all([
    ProductModel.find().lean(),
    CouponModel.find().lean(),
    OrderModel.find().lean(),
    PaymentModel.find().lean(),
    ReturnRequestModel.find().lean(),
    JobModel.find().lean(),
  ]);
  return { products, coupons, orders, payments, returns, jobs } as unknown as StoredState;
}

/** Rules that hold after every committed transaction, even in the middle of a run. */
export function checkCommittedState(
  state: Pick<StoredState, 'products' | 'coupons' | 'orders' | 'returns'>,
  expected: Pick<Expectations, 'initialStock'>,
): Violation[] {
  return [...checkStock(state, expected.initialStock), ...checkCoupons(state)];
}

/** Every rule. Holds once webhooks, jobs and retries have caught up. */
export function checkSettledState(
  state: StoredState,
  stripe: FakeStripe,
  expected: Expectations,
): Violation[] {
  return [
    ...checkCommittedState(state, expected),
    ...checkCharges(state, stripe, expected),
    ...checkRefunds(state, stripe, expected),
    ...checkStatuses(state, expected),
    ...checkEmails(state),
    ...checkCarts(state, expected.submittedCarts),
  ];
}

function checkStock(
  { products, orders, returns }: Pick<StoredState, 'products' | 'orders' | 'returns'>,
  initialStock: ReadonlyMap<string, number>,
): Violation[] {
  const expected = new Map(initialStock);
  const move = (key: string, quantity: number) =>
    expected.set(key, (expected.get(key) ?? 0) + quantity);
  for (const order of orders) {
    if (order.orderStatus === OrderStatus.CANCELLED) continue;
    for (const item of order.items) move(stockKey(item.productId, item.variantId), -item.quantity);
  }
  for (const request of returns.filter(({ restocked }) => restocked)) {
    for (const item of request.items) move(stockKey(item.productId, item.variantId), item.quantity);
  }

  const violations: Violation[] = [];
  for (const product of products) {
    const shelves = product.variants.length
      ? product.variants.map((variant) => ({
          key: stockKey(product._id, (variant as { _id?: unknown })._id),
          stock: variant.stock,
        }))
      : [{ key: stockKey(product._id), stock: product.stock }];
    for (const { key, stock } of shelves) {
      if (stock < 0) violations.push({ rule: 'stock-negative', detail: `${key} has ${stock}` });
      if (stock !== expected.get(key)) {
        violations.push({
          rule: 'stock-not-conserved',
          detail: `${key} has ${stock}, orders and returns leave ${expected.get(key)}`,
        });
      }
    }
    const total = shelves.reduce((sum, { stock }) => sum + stock, 0);
    if (product.stock !== total) {
      violations.push({
        rule: 'stock-not-conserved',
        detail: `product ${String(product._id)} has ${product.stock}, its variants ${total}`,
      });
    }
  }
  return violations;
}

function checkCoupons({ coupons, orders }: Pick<StoredState, 'coupons' | 'orders'>): Violation[] {
  const violations: Violation[] = [];
  for (const coupon of coupons) {
    const live = orders.filter(
      ({ couponCode, orderStatus }) =>
        couponCode === coupon.code && orderStatus !== OrderStatus.CANCELLED,
    );
    if (live.length !== coupon.usedCount) {
      violations.push({
        rule: 'coupon-count',
        detail: `${coupon.code} counts ${coupon.usedCount} uses, ${live.length} orders hold it`,
      });
    }
    if (coupon.usageLimit && live.length > coupon.usageLimit) {
      violations.push({
        rule: 'coupon-limit',
        detail: `${coupon.code} used ${live.length} of ${coupon.usageLimit} times`,
      });
    }
    const byCustomer = new Map<string, number>();
    for (const { userId } of live) {
      byCustomer.set(String(userId), (byCustomer.get(String(userId)) ?? 0) + 1);
    }
    for (const [customer, uses] of byCustomer) {
      if (coupon.perUserLimit && uses > coupon.perUserLimit) {
        violations.push({
          rule: 'coupon-limit',
          detail: `customer ${customer} used ${coupon.code} ${uses} times`,
        });
      }
    }
  }
  return violations;
}

/** Charges at Stripe, grouped by the order they were made for. */
function chargesByOrder(stripe: FakeStripe) {
  const orderOf = new Map(
    [...stripe.sessions.values()].map((session) => [
      session.payment_intent,
      session.client_reference_id ?? '',
    ]),
  );
  const grouped = new Map<string, Array<{ intent: string; paid: number; refunded: number }>>();
  for (const charge of stripe.charges.values()) {
    const orderId = orderOf.get(charge.payment_intent) ?? '';
    grouped.set(orderId, [
      ...(grouped.get(orderId) ?? []),
      { intent: charge.payment_intent, paid: charge.amount, refunded: charge.amount_refunded },
    ]);
  }
  return grouped;
}

function checkCharges(
  { orders, payments }: StoredState,
  stripe: FakeStripe,
  { reportedOrders }: Expectations,
): Violation[] {
  const violations: Violation[] = [];
  const orderById = new Map(orders.map((order) => [String(order._id), order]));
  const paymentByOrder = new Map(payments.map((payment) => [String(payment.orderId), payment]));

  for (const [orderId, charges] of chargesByOrder(stripe)) {
    if (charges.length > 1) {
      violations.push({
        rule: 'charged-twice',
        detail: `order ${orderId} has ${charges.length} charges`,
      });
    }
    const order = orderById.get(orderId);
    const payment = paymentByOrder.get(orderId);
    for (const { intent, paid, refunded } of charges) {
      if (order && paid !== cents(order.totalAmount)) {
        violations.push({
          rule: 'wrong-amount',
          detail: `order ${orderId} costs ${order.totalAmount}, the customer paid ${paid / 100}`,
        });
      }
      const isRecorded =
        payment?.stripePaymentIntentId === intent &&
        [PaymentStatus.PAID, PaymentStatus.REFUNDED].includes(payment.status);
      const isKept = order !== undefined && order.orderStatus !== OrderStatus.CANCELLED;
      const isSettled = isRecorded && (isKept || refunded === paid);
      if (!isSettled && !reportedOrders.has(orderId)) {
        violations.push({
          rule: 'payment-unaccounted',
          detail: `${intent} for order ${orderId}: order ${order?.orderStatus}, payment ${payment?.status}`,
        });
      }
    }
  }

  const paidOrders = new Set(
    [...stripe.sessions.values()]
      .filter(({ payment_status }) => payment_status !== 'unpaid')
      .map(({ client_reference_id }) => client_reference_id),
  );
  for (const { orderId, status } of payments) {
    const claimsMoney = [PaymentStatus.PAID, PaymentStatus.REFUNDED].includes(status);
    if (claimsMoney && !paidOrders.has(String(orderId))) {
      violations.push({ rule: 'paid-without-charge', detail: `order ${String(orderId)}` });
    }
  }
  return violations;
}

function checkRefunds(
  { orders, payments, returns }: StoredState,
  stripe: FakeStripe,
  { staffRefunds, reportedOrders }: Expectations,
): Violation[] {
  const violations: Violation[] = [];
  const recorded = new Map(
    payments.map(({ orderId, refundAmount }) => [String(orderId), cents(refundAmount)]),
  );
  const requested = new Map(staffRefunds);
  for (const request of returns) {
    if (request.status !== ReturnStatus.REFUNDED || request.refundMethod !== 'stripe') continue;
    const orderId = String(request.orderId);
    requested.set(orderId, (requested.get(orderId) ?? 0) + cents(request.refundAmount));
  }

  const charges = chargesByOrder(stripe);
  for (const { _id } of orders) {
    const orderId = String(_id);
    const refunds = stripe.refunds.filter((refund) =>
      charges.get(orderId)?.some(({ intent }) => intent === refund.payment_intent),
    );
    const refunded = refunds.reduce((sum, { amount }) => sum + amount, 0);
    const paid = (charges.get(orderId) ?? []).reduce((sum, charge) => sum + charge.paid, 0);
    if (refunded > paid) {
      violations.push({
        rule: 'refund-exceeds-payment',
        detail: `order ${orderId} paid ${paid}, refunded ${refunded}`,
      });
    }
    if (refunded !== (requested.get(orderId) ?? 0)) {
      violations.push({
        rule: 'refund-not-as-requested',
        detail: `order ${orderId} should refund ${requested.get(orderId) ?? 0}, refunded ${refunded}`,
      });
    }
    if (refunded !== (recorded.get(orderId) ?? 0) && !reportedOrders.has(orderId)) {
      violations.push({
        rule: 'refund-not-recorded',
        detail: `order ${orderId} records ${recorded.get(orderId) ?? 0}, Stripe refunded ${refunded}`,
      });
    }
  }
  return violations;
}

const { PENDING, PROCESSING, SHIPPED, DELIVERED, CANCELLED, REFUNDED } = OrderStatus;

/** Order statuses that may go with each payment status of an online order. */
const ONLINE_STATUSES: Record<PaymentStatus, readonly OrderStatus[]> = {
  [PaymentStatus.PENDING]: [PENDING, CANCELLED],
  [PaymentStatus.FAILED]: [PENDING, CANCELLED],
  [PaymentStatus.PAID]: [PROCESSING, SHIPPED, DELIVERED],
  [PaymentStatus.REFUNDED]: [REFUNDED, CANCELLED],
};

function checkStatuses(
  { orders, payments, returns }: StoredState,
  { reportedOrders }: Expectations,
): Violation[] {
  const violations: Violation[] = [];
  const paymentByOrder = new Map(payments.map((payment) => [String(payment.orderId), payment]));

  for (const order of orders) {
    const orderId = String(order._id);
    if (reportedOrders.has(orderId)) continue;
    const { orderStatus, paymentStatus } = order;
    const report = (problem: string) =>
      violations.push({
        rule: 'status-mismatch',
        detail: `order ${orderId} is ${orderStatus}/${paymentStatus}: ${problem}`,
      });

    if (order.paymentMethod === PaymentMethod.CASH_ON_DELIVERY) {
      if ((paymentStatus === PaymentStatus.PAID) !== (orderStatus === DELIVERED)) {
        report('cash is collected on delivery');
      }
      continue;
    }
    // A free order stays paid when it is cancelled, because there is nothing to give back.
    const isFreeAndCancelled = order.totalAmount === 0 && orderStatus === CANCELLED;
    if (!ONLINE_STATUSES[paymentStatus].includes(orderStatus) && !isFreeAndCancelled) {
      report('these cannot go together');
    }
    const payment = paymentByOrder.get(orderId);
    if ((payment?.status ?? PaymentStatus.PENDING) !== paymentStatus) {
      report(`its payment is ${payment?.status}`);
    }
  }

  const orderById = new Map(orders.map((order) => [String(order._id), order]));
  const returned = new Map<string, number>();
  for (const request of returns) {
    if ([ReturnStatus.REJECTED, ReturnStatus.CANCELLED].includes(request.status)) continue;
    for (const item of request.items) {
      const key = `${String(request.orderId)} ${stockKey(item.productId, item.variantId)}`;
      returned.set(key, (returned.get(key) ?? 0) + item.quantity);
    }
  }
  for (const [key, quantity] of returned) {
    const [orderId, item] = key.split(' ');
    const bought = (orderById.get(orderId)?.items ?? [])
      .filter(({ productId, variantId }) => stockKey(productId, variantId) === item)
      .reduce((sum, line) => sum + line.quantity, 0);
    if (quantity > bought) {
      violations.push({
        rule: 'returned-too-many',
        detail: `order ${orderId} bought ${bought} of ${item}, returns claim ${quantity}`,
      });
    }
  }
  return violations;
}

/** Each change that customers hear about has exactly one email, and no email lacks its change. */
function checkEmails({ orders, returns, jobs }: StoredState): Violation[] {
  const expected = new Set<string>();
  for (const order of orders) {
    const id = String(order._id);
    const isPaid = [PaymentStatus.PAID, PaymentStatus.REFUNDED].includes(order.paymentStatus);
    if (isPaid || order.paymentMethod === PaymentMethod.CASH_ON_DELIVERY) {
      expected.add(`order-confirmation:${id}`);
    }
    for (const { status } of order.statusHistory) {
      if (status !== PENDING) expected.add(`order-status:${id}:${status}`);
    }
  }
  for (const request of returns) {
    for (const { status } of request.statusHistory) {
      expected.add(`return-status:${String(request._id)}:${status}`);
    }
  }

  // Finished jobs drop their payload, so only the key still says what an email was about.
  const queued = new Map<string, number>();
  for (const { dedupeKey } of jobs) {
    queued.set(String(dedupeKey), (queued.get(String(dedupeKey)) ?? 0) + 1);
  }
  return [
    ...[...expected]
      .filter((key) => !queued.has(key))
      .map((detail) => ({ rule: 'email-missing', detail })),
    ...[...queued.keys()]
      .filter((key) => !expected.has(key))
      .map((detail) => ({ rule: 'email-without-cause', detail })),
    ...[...queued]
      .filter(([, count]) => count > 1)
      .map(([key, count]) => ({ rule: 'email-queued-twice', detail: `${key} ×${count}` })),
  ];
}

function checkCarts(
  { orders }: StoredState,
  submittedCarts: ReadonlyMap<string, number>,
): Violation[] {
  return [...submittedCarts].flatMap(([customer, carts]) => {
    const placed = orders.filter(({ userId }) => String(userId) === customer).length;
    return placed === carts
      ? []
      : [
          {
            rule: 'cart-ordered-wrongly',
            detail: `customer ${customer} submitted ${carts} carts and has ${placed} orders`,
          },
        ];
  });
}
