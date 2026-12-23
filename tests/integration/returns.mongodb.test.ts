import type { Application } from 'express';
import request from 'supertest';
import { ReturnReason } from '../../src/domain/entities/ReturnRequest';
import { OrderStatus } from '../../src/domain/enums/OrderStatus';
import { PaymentMethod } from '../../src/domain/enums/PaymentMethod';
import { PaymentStatus } from '../../src/domain/enums/PaymentStatus';
import { OrderModel } from '../../src/infrastructure/database/models/OrderModel';
import { ReturnRequestModel } from '../../src/infrastructure/database/models/ReturnRequestModel';
import {
  createAccount,
  describeWithReplicaSet,
  startMongoApp,
  stopMongoApp,
} from '../support/mongoApp';

describeWithReplicaSet('Returns in MongoDB', () => {
  let app: Application;

  beforeAll(async () => {
    app = await startMongoApp();
  });

  afterAll(stopMongoApp);

  it('lets only one of several simultaneous requests claim an item', async () => {
    const customer = await createAccount();
    const productId = '64b0000000000000000000aa';
    const order = await OrderModel.create({
      orderNumber: 'ORD-RACE',
      userId: customer.id,
      items: [{ productId, name: 'Mug', sku: 'MUG', price: 25, quantity: 1, itemTotal: 25 }],
      shippingAddress: {
        fullName: 'Test Customer',
        phone: '5551234567',
        addressLine1: '1 Test Street',
        city: 'Testville',
        state: 'TS',
        postalCode: '12345',
        country: 'US',
      },
      paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
      paymentStatus: PaymentStatus.PAID,
      orderStatus: OrderStatus.DELIVERED,
      statusHistory: [{ status: OrderStatus.DELIVERED }],
      subtotal: 25,
      totalAmount: 37,
    });

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post(`/api/v1/returns/orders/${order.id}`)
          .set('Authorization', `Bearer ${customer.accessToken}`)
          .send({ items: [{ productId, quantity: 1 }], reason: ReturnReason.OTHER }),
      ),
    );

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 400, 400, 400, 400]);
    expect(await ReturnRequestModel.countDocuments({ orderId: order.id })).toBe(1);
  });
});
