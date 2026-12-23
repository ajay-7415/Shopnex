import type { Application } from 'express';
import request from 'supertest';
import Stripe from 'stripe';
import { JOB_TYPES } from '../../src/application/jobs/jobTypes';
import { env } from '../../src/config/env';
import { PaymentStatus } from '../../src/domain/enums/PaymentStatus';
import { ProductStatus } from '../../src/domain/enums/ProductStatus';
import { OrderModel } from '../../src/infrastructure/database/models/OrderModel';
import { PaymentModel } from '../../src/infrastructure/database/models/PaymentModel';
import { ProductRepository } from '../../src/infrastructure/database/repositories/ProductRepository';
import { JobModel } from '../../src/infrastructure/jobs/JobModel';
import {
  Account,
  createAccount,
  describeWithReplicaSet,
  startMongoApp,
  stopMongoApp,
} from '../support/mongoApp';

describeWithReplicaSet('Paying in MongoDB', () => {
  const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } = env;
  const secret = 'whsec_local_test_fixture';
  const stripe = new Stripe('sk_test_local_fixture');
  let app: Application;
  let customer: Account;
  let productId: string;

  beforeAll(async () => {
    env.STRIPE_SECRET_KEY = 'sk_test_local_fixture';
    env.STRIPE_WEBHOOK_SECRET = secret;
    app = await startMongoApp();
    customer = await createAccount();
    const product = await new ProductRepository().create({
      name: 'Mug',
      slug: 'mug',
      sku: 'MUG',
      price: 40,
      stock: 100,
      status: ProductStatus.PUBLISHED,
      isActive: true,
    });
    productId = product.id;
  });

  afterAll(async () => {
    Object.assign(env, { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET });
    await stopMongoApp();
  });

  const post = (path: string, body: object) =>
    request(app)
      .post(`/api/v1${path}`)
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .send(body);

  const order = (item: object, extra: object = {}) =>
    post('/orders', {
      items: [{ productId, quantity: 2, ...item }],
      shippingAddress: {
        fullName: 'Test Customer',
        phone: '5551234567',
        addressLine1: '1 Test Street',
        city: 'Testville',
        state: 'TS',
        postalCode: '12345',
        country: 'US',
      },
      paymentMethod: 'stripe',
      ...extra,
    });

  it('takes prices from the catalogue and never from the request', async () => {
    const honest = await order({}).expect(201);
    const forged = await order(
      { price: 0.01, itemTotal: 0.01 },
      {
        subtotal: 0,
        discount: 80,
        tax: 0,
        shippingFee: 0,
        totalAmount: 0.01,
        paymentStatus: 'PAID',
        orderStatus: 'DELIVERED',
        userId: '507f1f77bcf86cd799439011',
      },
    ).expect(201);

    const charged = ({ body: { data } }: request.Response) => ({
      userId: data.userId,
      items: data.items.map((item: { price: number; itemTotal: number }) => [
        item.price,
        item.itemTotal,
      ]),
      discount: data.discount,
      totalAmount: data.totalAmount,
      paymentStatus: data.paymentStatus,
      orderStatus: data.orderStatus,
    });
    expect(charged(forged)).toEqual(charged(honest));
    expect(forged.body.data).toMatchObject({ userId: customer.id, subtotal: 80, discount: 0 });
  });

  it.each([-1, 0, 0.5, 1e21, '2', null])('refuses a quantity of %p', async (quantity) => {
    await order({ quantity }).expect(400);
  });

  describe('Stripe events', () => {
    let orderId: string;
    let payload: string;

    beforeEach(async () => {
      orderId = (await order({}).expect(201)).body.data.id;
      const checkout = await post('/payments/checkout-session', { orderId }).expect(201);
      payload = JSON.stringify({
        id: `evt_${orderId}`,
        type: 'checkout.session.completed',
        data: {
          object: {
            id: checkout.body.data.sessionId,
            payment_status: 'paid',
            payment_intent: `pi_${orderId}`,
          },
        },
      });
    });

    const deliver = (signature: string) =>
      request(app)
        .post('/api/v1/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('Stripe-Signature', signature)
        .send(payload);

    const sign = (options: { secret?: string; timestamp?: number } = {}) =>
      stripe.webhooks.generateTestHeaderString({ payload, secret, ...options });

    const paymentStatus = async () => [
      (await OrderModel.findById(orderId).orFail()).paymentStatus,
      (await PaymentModel.findOne({ orderId }).orFail()).status,
    ];

    it('are refused when forged or captured long ago', async () => {
      await deliver(sign({ secret: 'whsec_someone_else' })).expect(400);
      await deliver(sign({ timestamp: Math.floor(Date.now() / 1000) - 3600 })).expect(400);

      expect(await paymentStatus()).toEqual([PaymentStatus.PENDING, PaymentStatus.PENDING]);
    });

    it('count once, even when delivered many times at once', async () => {
      const signature = sign();
      const responses = await Promise.all(Array.from({ length: 4 }, () => deliver(signature)));
      await deliver(signature).expect(200);

      expect(responses.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
      expect(await paymentStatus()).toEqual([PaymentStatus.PAID, PaymentStatus.PAID]);
      expect(
        await JobModel.countDocuments({
          type: JOB_TYPES.ORDER_CONFIRMATION_EMAIL,
          'payload.orderId': orderId,
        }),
      ).toBe(1);
    });
  });
});
