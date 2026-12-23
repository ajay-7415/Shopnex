import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import mongoose from 'mongoose';
import Stripe from 'stripe';
import { NotificationService } from '../../src/application/services/NotificationService';
import { PaymentService } from '../../src/application/services/PaymentService';
import { ReturnService } from '../../src/application/services/ReturnService';
import { env } from '../../src/config/env';
import { IOrder } from '../../src/domain/entities/Order';
import { ReturnReason, ReturnStatus } from '../../src/domain/entities/ReturnRequest';
import { OrderStatus } from '../../src/domain/enums/OrderStatus';
import { PaymentStatus } from '../../src/domain/enums/PaymentStatus';
import { MongoTransactionRunner } from '../../src/infrastructure/database/MongoTransactionRunner';
import { MongoWebhookReceiptStore } from '../../src/infrastructure/database/MongoWebhookReceiptStore';
import { OrderRepository } from '../../src/infrastructure/database/repositories/OrderRepository';
import { PaymentRepository } from '../../src/infrastructure/database/repositories/PaymentRepository';
import { ProductRepository } from '../../src/infrastructure/database/repositories/ProductRepository';
import { ReturnRepository } from '../../src/infrastructure/database/repositories/ReturnRepository';
import { MongoJobStore } from '../../src/infrastructure/jobs/MongoJobStore';
import { StripeProvider } from '../../src/infrastructure/payment/StripeProvider';
import { FakeStripe, NetworkFate } from '../simulation/FakeStripe';

// These need transactions, so the server must be a replica set.
const mongoUri = process.env.SHOPNEX_TEST_MONGODB_URI;
const describeWithReplicaSet = mongoUri?.includes('replicaSet=') ? describe : describe.skip;

describeWithReplicaSet('Payments, refunds and returns in MongoDB', () => {
  const userId = '507f1f77bcf86cd799439011';
  const productId = '507f1f77bcf86cd799439033';
  const originalSecret = env.STRIPE_WEBHOOK_SECRET;
  const orders = new OrderRepository();
  const payments = new PaymentRepository();
  const returns = new ReturnRepository();
  const transactions = new MongoTransactionRunner();
  let fates: NetworkFate[];
  let refundIsSlow: boolean;
  let stripe: FakeStripe;
  let paymentService: PaymentService;
  let returnService: ReturnService;

  beforeAll(async () => {
    env.STRIPE_WEBHOOK_SECRET = 'whsec_payments_test';
    mongoose.set('transactionAsyncLocalStorage', true);
    await mongoose.connect(mongoUri!, {
      dbName: `shopnex_payments_test_${randomUUID().replace(/-/g, '')}`,
      serverSelectionTimeoutMS: 5_000,
      // Supply the OS module directly so Jest's VM can build MongoDB handshake metadata.
      runtimeAdapters: { os },
    });
    // An index build blocks writes made while a transaction is open, so finish them all first.
    await Promise.all(Object.values(mongoose.connection.models).map((model) => model.init()));
  }, 30_000);

  beforeEach(async () => {
    // Every FakeStripe numbers its objects from one, so nothing may be left of the last test.
    const models = Object.values(mongoose.connection.models);
    await Promise.all(models.map((model) => model.collection.deleteMany({})));
    fates = [];
    refundIsSlow = false;
    stripe = new FakeStripe({
      onRequest: async () => fates.shift() ?? 'ok',
      refundIsSlow: () => refundIsSlow,
    });
    const client = stripe.createClient();
    const notifications = new NotificationService(new MongoJobStore());
    paymentService = new PaymentService(
      payments,
      orders,
      new StripeProvider({ client: () => client }),
      new MongoWebhookReceiptStore(),
      transactions,
      notifications,
    );
    returnService = new ReturnService(
      returns,
      orders,
      new ProductRepository(),
      payments,
      paymentService,
      transactions,
      notifications,
    );
  });

  afterAll(async () => {
    env.STRIPE_WEBHOOK_SECRET = originalSecret;
    try {
      if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  /** An order of two $20 items: $40, $10 shipping and $3.20 tax. */
  const createOrder = (changes: Partial<IOrder> = {}) =>
    orders.create({
      orderNumber: `ORD-${randomUUID()}`,
      userId,
      items: [{ productId, name: 'Mug', sku: 'MUG', price: 20, quantity: 2, itemTotal: 40 }],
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
      subtotal: 40,
      discount: 0,
      shippingFee: 10,
      tax: 3.2,
      totalAmount: 53.2,
      statusHistory: [],
      ...changes,
    });

  const deliver = async ({ payload }: { payload: string }) => {
    const signature = stripe
      .createClient()
      .webhooks.generateTestHeaderString({ payload, secret: env.STRIPE_WEBHOOK_SECRET });
    await paymentService.handleSignedWebhook(Buffer.from(payload), signature);
  };
  const deliverAll = async () => {
    for (const event of stripe.events.splice(0)) await deliver(event);
  };

  const openCheckout = (orderId: string, successUrl = 'https://shop.test/thanks') =>
    paymentService.createCheckoutSession(userId, 'buyer@example.test', { orderId, successUrl });

  const createPaidOrder = async () => {
    const { id } = await createOrder();
    stripe.pay((await openCheckout(id)).sessionId);
    await deliverAll();
    return id;
  };

  const createDeliveredOrder = async () => {
    const id = await createPaidOrder();
    await orders.update(id, {
      orderStatus: OrderStatus.DELIVERED,
      statusHistory: [{ status: OrderStatus.DELIVERED, changedAt: new Date() }],
    });
    return id;
  };

  const requestReturn = (orderId: string, quantity: number) =>
    returnService.requestReturn(userId, orderId, {
      items: [{ productId, quantity }],
      reason: ReturnReason.NO_LONGER_NEEDED,
    });

  it('accepts each item in one return only, even when two are requested together', async () => {
    const orderId = await createDeliveredOrder();

    const results = await Promise.allSettled([
      requestReturn(orderId, 2),
      requestReturn(orderId, 2),
    ]);

    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    await expect(returns.findByOrderId(orderId)).resolves.toHaveLength(1);
  });

  describe('when the answer to a new checkout was lost', () => {
    const FROM_THE_APP = 'https://app.shop.test/thanks';
    const loseCheckout = async () => {
      const { id } = await createOrder();
      fates = ['lost'];
      await expect(openCheckout(id)).rejects.toBeInstanceOf(Stripe.errors.StripeConnectionError);
      return { id, lost: [...stripe.sessions.keys()][0] };
    };

    it('continues the same checkout from another device, so it can be paid only once', async () => {
      const { id, lost } = await loseCheckout();

      const { sessionId } = await openCheckout(id, FROM_THE_APP);
      for (const session of stripe.sessions.keys()) stripe.pay(session);
      await deliverAll();

      expect(sessionId).toBe(lost);
      expect(stripe.charges.size).toBe(1);
      await expect(orders.findById(id)).resolves.toMatchObject({
        paymentStatus: PaymentStatus.PAID,
      });
    });

    it('opens a new checkout once the lost one has expired', async () => {
      const { id, lost } = await loseCheckout();
      stripe.sessions.get(lost)!.status = 'expired';

      const { sessionId } = await openCheckout(id, FROM_THE_APP);
      expect(sessionId).not.toBe(lost);
      expect(stripe.sessions.get(sessionId)).toMatchObject({ status: 'open' });
    });
  });

  it('remembers a refund that is reported before its payment', async () => {
    const { id } = await createOrder();
    stripe.pay((await openCheckout(id)).sessionId);
    const [charge] = [...stripe.charges.values()];
    stripe.refundFromDashboard(charge.id, 1000);
    const [intentSucceeded, sessionCompleted, refunded] = stripe.events;

    await expect(deliver(refunded)).rejects.toMatchObject({ code: 'PAYMENT_NOT_READY' });
    await deliver(sessionCompleted);
    await deliver(intentSucceeded);
    await deliver(refunded);

    await expect(payments.findByOrderId(id)).resolves.toMatchObject({
      status: PaymentStatus.PAID,
      refundAmount: 10,
    });
  });

  it('ignores refunds of payments made outside the shop', async () => {
    await createPaidOrder();
    const [charge] = [...stripe.charges.values()];
    charge.metadata = {};
    charge.payment_intent = 'pi_from_another_app';
    stripe.refundFromDashboard(charge.id, 1000);
    await expect(deliverAll()).resolves.toBeUndefined();
  });

  it('changes a return only together with the email about it', async () => {
    const orderId = await createDeliveredOrder();
    const { id } = await requestReturn(orderId, 1);
    const queue = jest.spyOn(NotificationService.prototype, 'returnStatusChanged');
    queue.mockRejectedValue(new Error('Database went away'));
    await expect(returnService.cancel(userId, id)).rejects.toThrow('Database went away');
    await expect(returnService.reject(id, 'Worn')).rejects.toThrow('Database went away');
    await expect(returnService.approve(id)).rejects.toThrow('Database went away');
    await expect(returns.findById(id)).resolves.toMatchObject({ status: ReturnStatus.REQUESTED });
    queue.mockRestore();

    await returnService.approve(id);
    await returnService.receive(id, false);
    jest
      .spyOn(NotificationService.prototype, 'returnStatusChanged')
      .mockRejectedValueOnce(new Error('Database went away'));
    await expect(returnService.refund(id)).rejects.toThrow('Database went away');
    await expect(returns.findById(id)).resolves.toMatchObject({ status: ReturnStatus.RECEIVED });
    await expect(returnService.refund(id)).resolves.toMatchObject({
      status: ReturnStatus.REFUNDED,
    });
    expect(stripe.refunds).toHaveLength(1);
  });

  it('keeps the reason of a refund for staff only', async () => {
    const id = await createPaidOrder();
    await paymentService.processRefund(id, { amount: 10, reason: 'Arrived scratched' });

    const seenBy = (role: string) => paymentService.getPaymentByOrderId(id, userId, role);
    await expect(seenBy('admin')).resolves.toMatchObject({ refundReason: 'Arrived scratched' });
    expect((await seenBy('customer')).refundReason).toBeUndefined();
  });

  describe('when a refund is repeated with the same key', () => {
    const refund = (orderId: string, amount?: number) =>
      paymentService.processRefund(orderId, { amount }, 'refund-1');
    /** The search for an earlier refund gets through, then the answer to the new one is lost. */
    const loseTheAnswer = async (request: Promise<unknown>) => {
      await expect(request).rejects.toBeInstanceOf(Stripe.errors.StripeConnectionError);
    };

    it('finishes a return although a webhook recorded its refund first', async () => {
      const orderId = await createDeliveredOrder();
      const { id } = await requestReturn(orderId, 2);
      await returnService.approve(id);
      await returnService.receive(id, false);

      fates = ['ok', 'lost'];
      await loseTheAnswer(returnService.refund(id));
      await deliverAll();
      // Only $13.20 is left on the payment now, less than the return is worth.
      await expect(payments.findByOrderId(orderId)).resolves.toMatchObject({ refundAmount: 40 });

      await expect(returnService.refund(id)).resolves.toMatchObject({
        status: ReturnStatus.REFUNDED,
        refundReference: stripe.refunds[0].id,
      });
      expect(stripe.refunds).toHaveLength(1);
    });

    it('pays once even after Stripe has forgotten the key', async () => {
      const orderId = await createPaidOrder();
      fates = ['ok', 'lost'];
      await loseTheAnswer(refund(orderId, 10));
      stripe.forgetIdempotencyKeys();

      await expect(refund(orderId, 10)).resolves.toMatchObject({ refundAmount: 10 });
      expect(stripe.refunds).toHaveLength(1);
    });

    it('answers again after the full amount was refunded', async () => {
      const orderId = await createPaidOrder();
      await refund(orderId);
      await expect(refund(orderId)).resolves.toMatchObject({
        status: PaymentStatus.REFUNDED,
        refundAmount: 53.2,
      });
      expect(stripe.refunds).toHaveLength(1);
    });

    it('confirms a refund that Stripe was still processing', async () => {
      const orderId = await createPaidOrder();
      refundIsSlow = true;
      await expect(refund(orderId, 10)).rejects.toMatchObject({ code: 'REFUND_NOT_CONFIRMED' });
      stripe.refunds[0].status = 'succeeded';

      await expect(refund(orderId, 10)).resolves.toMatchObject({ refundAmount: 10 });
    });

    it('refuses the key for a different amount', async () => {
      const orderId = await createPaidOrder();
      await refund(orderId, 10);
      await expect(refund(orderId, 11)).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
      expect(stripe.refunds).toHaveLength(1);
    });
  });
});
