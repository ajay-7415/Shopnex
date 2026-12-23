import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import mongoose from 'mongoose';
import { NotificationService } from '../../src/application/services/NotificationService';
import { PaymentService } from '../../src/application/services/PaymentService';
import { ReturnService } from '../../src/application/services/ReturnService';
import { env } from '../../src/config/env';
import { IOrder } from '../../src/domain/entities/Order';
import { ReturnReason } from '../../src/domain/entities/ReturnRequest';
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

  beforeEach(() => {
    fates = [];
    stripe = new FakeStripe({ onRequest: async () => fates.shift() ?? 'ok' });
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
});
