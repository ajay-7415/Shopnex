import type { Application } from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { ReturnReason, ReturnStatus } from '../../src/domain/entities/ReturnRequest';
import { OrderStatus } from '../../src/domain/enums/OrderStatus';
import { PaymentMethod } from '../../src/domain/enums/PaymentMethod';
import { PaymentStatus } from '../../src/domain/enums/PaymentStatus';
import { ProductStatus } from '../../src/domain/enums/ProductStatus';
import { UserRole } from '../../src/domain/enums/UserRole';
import { OrderModel } from '../../src/infrastructure/database/models/OrderModel';
import { PaymentModel } from '../../src/infrastructure/database/models/PaymentModel';
import { ReturnRequestModel } from '../../src/infrastructure/database/models/ReturnRequestModel';
import { ReviewModel } from '../../src/infrastructure/database/models/ReviewModel';
import { ProductRepository } from '../../src/infrastructure/database/repositories/ProductRepository';
import { UserRepository } from '../../src/infrastructure/database/repositories/UserRepository';
import {
  Account,
  createAccount,
  describeWithReplicaSet,
  signIn,
  startMongoApp,
  stopMongoApp,
} from '../support/mongoApp';
import { ROUTE_POLICIES } from '../support/routePolicies';

interface Records {
  productId: string;
  deliveredOrderId: string;
  pendingOrderId: string;
  paymentId: string;
  returnId: string;
  reviewId: string;
  addressId: string;
  sessionId: string;
}

interface Attempt {
  path: string;
  body?: object;
}

/** How to call each owner-only route for one customer's records. */
const OWNER_ROUTES: Record<string, (records: Records) => Attempt> = {
  'DELETE /auth/sessions/:id': ({ sessionId }) => ({ path: `/auth/sessions/${sessionId}` }),
  'PATCH /users/me/addresses/:addressId': ({ addressId }) => ({
    path: `/users/me/addresses/${addressId}`,
    body: { city: 'Changed' },
  }),
  'DELETE /users/me/addresses/:addressId': ({ addressId }) => ({
    path: `/users/me/addresses/${addressId}`,
  }),
  'POST /users/me/addresses/:addressId/default': ({ addressId }) => ({
    path: `/users/me/addresses/${addressId}/default`,
  }),
  'GET /orders/:id': ({ pendingOrderId }) => ({ path: `/orders/${pendingOrderId}` }),
  'GET /orders/:id/tracking': ({ pendingOrderId }) => ({
    path: `/orders/${pendingOrderId}/tracking`,
  }),
  'GET /orders/:id/receipt': ({ deliveredOrderId }) => ({
    path: `/orders/${deliveredOrderId}/receipt`,
  }),
  'PATCH /orders/:id/cancel': ({ pendingOrderId }) => ({
    path: `/orders/${pendingOrderId}/cancel`,
    body: {},
  }),
  'POST /payments/checkout-session': ({ pendingOrderId }) => ({
    path: '/payments/checkout-session',
    body: { orderId: pendingOrderId },
  }),
  'GET /payments/:id': ({ paymentId }) => ({ path: `/payments/${paymentId}` }),
  'GET /payments/order/:orderId': ({ pendingOrderId }) => ({
    path: `/payments/order/${pendingOrderId}`,
  }),
  'DELETE /reviews/:id': ({ reviewId }) => ({ path: `/reviews/${reviewId}` }),
  'POST /returns/orders/:orderId': ({ deliveredOrderId, productId }) => ({
    path: `/returns/orders/${deliveredOrderId}`,
    body: { items: [{ productId, quantity: 1 }], reason: ReturnReason.OTHER },
  }),
  'GET /returns/:id': ({ returnId }) => ({ path: `/returns/${returnId}` }),
  'POST /returns/:id/cancel': ({ returnId }) => ({ path: `/returns/${returnId}/cancel` }),
};

const shippingAddress = {
  fullName: 'Test Customer',
  phone: '5551234567',
  addressLine1: '1 Test Street',
  city: 'Testville',
  state: 'TS',
  postalCode: '12345',
  country: 'US',
};

describeWithReplicaSet('Ownership of customer records', () => {
  let app: Application;
  let owner: Account;
  let otherCustomer: Account;
  let admin: Account;
  let superAdmin: Account;
  let records: Records;
  let fixtures = 0;

  beforeAll(async () => {
    app = await startMongoApp();
    [owner, otherCustomer, admin, superAdmin] = await Promise.all([
      createAccount(),
      createAccount(),
      createAccount(UserRole.ADMIN),
      createAccount(UserRole.SUPER_ADMIN),
    ]);
  });

  afterAll(stopMongoApp);

  async function createRecords(userId: string): Promise<Records> {
    const suffix = `${++fixtures}`;
    const product = await new ProductRepository().create({
      name: `Product ${suffix}`,
      slug: `product-${suffix}`,
      sku: `SKU-${suffix}`,
      price: 25,
      stock: 10,
      status: ProductStatus.PUBLISHED,
    });
    const order = {
      userId,
      items: [
        {
          productId: product.id,
          name: product.name,
          sku: product.sku,
          price: 25,
          quantity: 3,
          itemTotal: 75,
        },
      ],
      shippingAddress,
      subtotal: 75,
      totalAmount: 91,
    };
    const [delivered, pending] = await OrderModel.create([
      {
        ...order,
        orderNumber: `ORD-DELIVERED-${suffix}`,
        paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
        paymentStatus: PaymentStatus.PAID,
        orderStatus: OrderStatus.DELIVERED,
        statusHistory: [{ status: OrderStatus.DELIVERED }],
      },
      { ...order, orderNumber: `ORD-PENDING-${suffix}`, paymentMethod: PaymentMethod.STRIPE },
    ]);
    const payment = await PaymentModel.create({
      orderId: pending.id,
      userId,
      amount: 91,
      stripeSessionId: `cs_test_fixture_${suffix}`,
    });
    const returned = await ReturnRequestModel.create({
      returnNumber: `RMA-${suffix}`,
      orderId: delivered.id,
      orderNumber: delivered.orderNumber,
      userId,
      items: [
        {
          productId: product.id,
          name: product.name,
          sku: product.sku,
          unitPrice: 25,
          quantity: 1,
          refundAmount: 25,
        },
      ],
      reason: ReturnReason.OTHER,
      status: ReturnStatus.REQUESTED,
      refundAmount: 25,
    });
    const review = await ReviewModel.create({
      productId: product.id,
      userId,
      rating: 5,
      title: 'Great',
      comment: 'Works as described',
    });
    const addresses = await new UserRepository().addAddress(userId, {
      street: `${suffix} Private Road`,
      city: 'Testville',
      state: 'TS',
      postalCode: '12345',
      country: 'US',
      isDefault: false,
    });
    return {
      productId: product.id,
      deliveredOrderId: delivered.id,
      pendingOrderId: pending.id,
      paymentId: payment.id,
      returnId: returned.id,
      reviewId: review.id,
      addressId: addresses!.at(-1)!.id!,
      sessionId: (await signIn(userId)).sessionId,
    };
  }

  /** Every document in the database, to show that a refused call changed nothing. */
  async function snapshot(): Promise<string> {
    const collections = await mongoose.connection.db!.collections();
    const documents = await Promise.all(
      collections.map(async (collection) => [
        collection.collectionName,
        await collection.find().sort({ _id: 1 }).toArray(),
      ]),
    );
    return JSON.stringify(documents.sort(([a], [b]) => String(a).localeCompare(String(b))));
  }

  const send = (route: string, { path, body }: Attempt, account: Account) => {
    const method = route.split(' ')[0].toLowerCase() as 'get' | 'post' | 'patch' | 'delete';
    return request(app)
      [method](`/api/v1${path}`)
      .set('Authorization', `Bearer ${account.accessToken}`)
      .send(body);
  };

  beforeEach(async () => {
    records = await createRecords(owner.id);
  });

  it('covers every route declared as owner-only', () => {
    const declared = Object.keys(ROUTE_POLICIES).filter(
      (route) => ROUTE_POLICIES[route].access === 'owner',
    );
    expect(Object.keys(OWNER_ROUTES).sort()).toEqual(declared.sort());
  });

  describe.each(Object.entries(OWNER_ROUTES))('%s', (route, attempt) => {
    const policy = ROUTE_POLICIES[route];
    const staffAllowed = policy.access === 'owner' && policy.staff;

    it('refuses another customer, changes nothing, and then serves the owner', async () => {
      const before = await snapshot();
      const refused = await send(route, attempt(records), otherCustomer);
      expect([403, 404]).toContain(refused.status);
      expect(refused.body.data).toBeNull();
      expect(await snapshot()).toBe(before);

      const served = await send(route, attempt(records), owner);
      expect(served.status).toBeLessThan(300);
    });

    it.each(['admin', 'super admin'])(
      `${staffAllowed ? 'serves' : 'refuses'} the %s`,
      async (role) => {
        const { status } = await send(
          route,
          attempt(records),
          role === 'admin' ? admin : superAdmin,
        );
        if (staffAllowed) expect(status).toBeLessThan(300);
        else expect([403, 404]).toContain(status);
      },
    );
  });

  it.each(['/orders', '/returns', '/cart', '/wishlist', '/users/me/addresses', '/auth/sessions'])(
    'GET %s shows only the caller’s own records',
    async (path) => {
      const attempts = {
        cart: { path: '/cart/items', body: { productId: records.productId, quantity: 1 } },
        wishlist: { path: `/wishlist/products/${records.productId}` },
      };
      await send('POST', attempts.cart, owner).expect(200);
      await send('POST', attempts.wishlist, owner).expect(200);

      const identifiers = Object.values(records);
      const own = await send('GET', { path }, owner).expect(200);
      expect(identifiers.some((id) => own.text.includes(id))).toBe(true);
      const others = await send('GET', { path }, otherCustomer).expect(200);
      expect(identifiers.filter((id) => others.text.includes(id))).toEqual([]);
    },
  );
});
