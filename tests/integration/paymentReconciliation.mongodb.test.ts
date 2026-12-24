import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import mongoose from 'mongoose';
import { PaymentReconciliationService } from '../../src/application/services/PaymentReconciliationService';
import { PaymentMismatchType } from '../../src/domain/entities/PaymentMismatch';
import { OrderStatus } from '../../src/domain/enums/OrderStatus';
import { PaymentStatus } from '../../src/domain/enums/PaymentStatus';
import { OrderRepository } from '../../src/infrastructure/database/repositories/OrderRepository';
import { PaymentReconciliationRepository } from '../../src/infrastructure/database/repositories/PaymentReconciliationRepository';
import { PaymentRepository } from '../../src/infrastructure/database/repositories/PaymentRepository';
import { StripePaymentLedger } from '../../src/infrastructure/payment/StripePaymentLedger';
import { StripeProvider } from '../../src/infrastructure/payment/StripeProvider';
import { FakeStripe, NetworkFate } from '../simulation/FakeStripe';

const mongoUri = process.env.SHOPNEX_TEST_MONGODB_URI;
const describeWithMongo = mongoUri ? describe : describe.skip;

const HOUR_MS = 60 * 60_000;

describeWithMongo('Payment reconciliation in MongoDB', () => {
  const userId = '507f1f77bcf86cd799439011';
  const productId = '507f1f77bcf86cd799439033';
  const orders = new OrderRepository();
  const payments = new PaymentRepository();
  const repository = new PaymentReconciliationRepository();
  let fates: NetworkFate[];
  /** Two hours ago by default, so that no webhook can still be on its way. */
  let stripeTime: Date;
  let stripe: FakeStripe;
  let provider: StripeProvider;
  let service: PaymentReconciliationService;

  beforeAll(async () => {
    await mongoose.connect(mongoUri!, {
      dbName: `shopnex_reconciliation_test_${randomUUID().replace(/-/g, '')}`,
      serverSelectionTimeoutMS: 5_000,
      // Supply the OS module directly so Jest's VM can build MongoDB handshake metadata.
      runtimeAdapters: { os },
    });
    await Promise.all(Object.values(mongoose.connection.models).map((model) => model.init()));
  }, 30_000);

  beforeEach(async () => {
    const models = Object.values(mongoose.connection.models);
    await Promise.all(models.map((model) => model.collection.deleteMany({})));
    fates = [];
    stripeTime = new Date(Date.now() - 2 * HOUR_MS);
    stripe = new FakeStripe({
      onRequest: async () => fates.shift() ?? 'ok',
      now: () => stripeTime,
    });
    const client = stripe.createClient();
    provider = new StripeProvider({ client: () => client });
    service = new PaymentReconciliationService(
      new StripePaymentLedger({ client: () => client }),
      repository,
    );
  });

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  /** An order with an open checkout, as it is before any webhook arrives. */
  const checkOut = async () => {
    const order = await orders.create({
      orderNumber: `ORD-${randomUUID()}`,
      userId,
      items: [{ productId, name: 'Mug', sku: 'MUG', price: 50, quantity: 1, itemTotal: 50 }],
      shippingAddress: {
        fullName: 'Test Customer',
        phone: '5550100',
        addressLine1: '1 Test Street',
        city: 'Testville',
        state: 'TS',
        postalCode: '12345',
        country: 'US',
      },
      paymentMethod: 'stripe',
      paymentStatus: PaymentStatus.PENDING,
      orderStatus: OrderStatus.PENDING,
      subtotal: 50,
      discount: 0,
      shippingFee: 0,
      tax: 0,
      totalAmount: 50,
      statusHistory: [],
    });
    const { sessionId } = await provider.createCheckoutSession({
      orderId: order.id,
      orderNumber: order.orderNumber,
      amount: 50,
    });
    await payments.create({
      orderId: order.id,
      userId,
      amount: 50,
      status: PaymentStatus.PENDING,
      stripeSessionId: sessionId,
    });
    return { orderId: order.id, sessionId };
  };
  const recordPayment = async (orderId: string) => {
    await payments.update(orderId, { status: PaymentStatus.PAID });
    await orders.update(orderId, {
      paymentStatus: PaymentStatus.PAID,
      orderStatus: OrderStatus.PROCESSING,
    });
  };
  const run = () =>
    service.runForPeriod({
      from: new Date(Date.now() - 24 * HOUR_MS),
      to: new Date(Date.now() + 1000),
    });
  const find = async (isOpen: boolean) =>
    (await service.getReport({ isOpen, page: 1, limit: 20 })).mismatches;

  it('reports a lost webhook once, and closes it when the payment is recorded', async () => {
    const { orderId, sessionId } = await checkOut();
    stripe.pay(sessionId);
    const writes = stripe.writes.length;

    await expect(run()).resolves.toMatchObject({ status: 'COMPLETED', checked: 1, open: 1 });
    const [first] = await find(true);
    expect(first).toMatchObject({
      type: PaymentMismatchType.PAYMENT_NOT_RECORDED,
      orderId,
      stripeSessionId: sessionId,
      stripeAmount: 50,
    });

    await expect(run()).resolves.toMatchObject({ open: 1 });
    const [second, ...others] = await find(true);
    expect(others).toEqual([]);
    expect(second.firstSeenAt).toEqual(first.firstSeenAt);
    expect(second.lastSeenAt.getTime()).toBeGreaterThan(first.lastSeenAt.getTime());

    // It only reports. The order is as it was, and Stripe was not asked to change anything.
    await expect(orders.findById(orderId)).resolves.toMatchObject({
      paymentStatus: PaymentStatus.PENDING,
    });
    expect(stripe.writes).toHaveLength(writes);

    await recordPayment(orderId);
    await expect(run()).resolves.toMatchObject({ open: 0 });
    await expect(find(true)).resolves.toEqual([]);
    await expect(find(false)).resolves.toMatchObject([{ id: first.id }]);
  });

  it('reports a cancelled order that was paid', async () => {
    const { orderId, sessionId } = await checkOut();
    stripe.pay(sessionId);
    await payments.update(orderId, { status: PaymentStatus.PAID });
    await orders.update(orderId, { orderStatus: OrderStatus.CANCELLED });

    await run();
    await expect(find(true)).resolves.toMatchObject([
      { type: PaymentMismatchType.PAID_ORDER_CANCELLED, orderStatus: OrderStatus.CANCELLED },
    ]);
  });

  it('reports a recorded payment that Stripe does not know', async () => {
    const { orderId, sessionId } = await checkOut();
    await recordPayment(orderId);
    stripe.sessions.delete(sessionId);

    await run();
    await expect(find(true)).resolves.toMatchObject([
      { type: PaymentMismatchType.NOT_PAID_IN_STRIPE, stripeAmount: 0, shopAmount: 50 },
    ]);
  });

  it('gives a webhook time to arrive', async () => {
    const { sessionId } = await checkOut();
    stripeTime = new Date();
    stripe.pay(sessionId);
    await expect(run()).resolves.toMatchObject({ checked: 1, open: 0 });

    stripeTime = new Date(Date.now() - 20 * 60_000);
    for (const charge of stripe.charges.values()) charge.created = stripeTime.getTime() / 1000;
    await expect(run()).resolves.toMatchObject({ open: 1 });
  });

  it('keeps watching a mismatch that is older than the period', async () => {
    const { orderId, sessionId } = await checkOut();
    stripe.pay(sessionId);
    await run();

    const recent = { from: new Date(Date.now() - HOUR_MS), to: new Date() };
    await expect(service.runForPeriod(recent)).resolves.toMatchObject({ open: 1 });
    await recordPayment(orderId);
    await expect(service.runForPeriod(recent)).resolves.toMatchObject({ open: 0 });
  });

  it('compares once per interval, although every instance asks', async () => {
    const results = await Promise.all([1, 2, 3].map(() => service.runScheduled(7 * 24 * 60, 72)));
    expect(results.filter(Boolean)).toHaveLength(1);
    await expect(service.runScheduled(7 * 24 * 60, 72)).resolves.toBeNull();
  });

  it('remembers a run that failed, and what was open before it', async () => {
    const { sessionId } = await checkOut();
    stripe.pay(sessionId);
    await run();

    fates = ['unreachable'];
    await expect(run()).rejects.toMatchObject({ statusCode: 502 });
    const { lastRun } = await service.getReport({ isOpen: true, page: 1, limit: 20 });
    expect(lastRun).toMatchObject({ status: 'FAILED', open: 1 });
    expect(lastRun?.error).toBeTruthy();
  });

  it('refuses a period that is empty or too long', async () => {
    const from = new Date('2026-01-01');
    await expect(service.runForPeriod({ from, to: from })).rejects.toThrow('start before');
    const to = new Date('2026-01-09');
    await expect(service.runForPeriod({ from, to })).rejects.toThrow('at most 7 days');
  });
});
