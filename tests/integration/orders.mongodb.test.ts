import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import mongoose from 'mongoose';
import { CartService } from '../../src/application/services/CartService';
import { CouponService } from '../../src/application/services/CouponService';
import { updateCouponSchema } from '../../src/presentation/validators/coupon.validator';
import { OrderCancellationService } from '../../src/application/services/OrderCancellationService';
import { OrderService } from '../../src/application/services/OrderService';
import { ProductService } from '../../src/application/services/ProductService';
import { OrderStatus } from '../../src/domain/enums/OrderStatus';
import { PaymentStatus } from '../../src/domain/enums/PaymentStatus';
import { ProductStatus } from '../../src/domain/enums/ProductStatus';
import { RedisCacheService } from '../../src/infrastructure/cache/RedisCacheService';
import { transactionRetries } from '../../src/shared/metrics/metrics';
import { MongoTransactionRunner } from '../../src/infrastructure/database/MongoTransactionRunner';
import { CartModel } from '../../src/infrastructure/database/models/CartModel';
import { CouponModel } from '../../src/infrastructure/database/models/CouponModel';
import { OrderModel } from '../../src/infrastructure/database/models/OrderModel';
import { CartRepository } from '../../src/infrastructure/database/repositories/CartRepository';
import { CategoryRepository } from '../../src/infrastructure/database/repositories/CategoryRepository';
import { CouponRepository } from '../../src/infrastructure/database/repositories/CouponRepository';
import {
  COUPON_COLLATION,
  OrderRepository,
} from '../../src/infrastructure/database/repositories/OrderRepository';
import { ProductRepository } from '../../src/infrastructure/database/repositories/ProductRepository';

// These need transactions, so the server must be a replica set.
const mongoUri = process.env.SHOPNEX_TEST_MONGODB_URI;
const describeWithReplicaSet = mongoUri?.includes('replicaSet=') ? describe : describe.skip;

describeWithReplicaSet('Carts and orders in MongoDB', () => {
  const userId = '507f1f77bcf86cd799439011';
  const products = new ProductRepository();
  const orders = new OrderRepository();
  const coupons = new CouponRepository();
  const carts = new CartRepository();
  const transactions = new MongoTransactionRunner();
  const cartService = new CartService(carts, products, transactions);
  const notifications = {
    orderPlaced: async () => undefined,
    orderStatusChanged: async () => undefined,
  };
  const orderService = new OrderService(
    orders,
    products,
    carts,
    coupons,
    transactions,
    new OrderCancellationService(
      orders,
      products,
      coupons,
      { findByOrderId: async () => null },
      { expireCheckoutSession: async () => undefined },
      notifications,
    ),
    notifications,
  );

  const createProduct = (sku: string, stock = 10) =>
    products.create({
      name: sku,
      slug: sku.toLowerCase(),
      sku,
      price: 100,
      stock,
      status: ProductStatus.PUBLISHED,
      isActive: true,
    });

  const orderDetails = {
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
  };

  const placeOrder = (productId: string, couponCode?: string) =>
    orderService.createOrder(userId, {
      ...orderDetails,
      items: [{ productId, quantity: 1 }],
      couponCode,
    });

  beforeAll(async () => {
    mongoose.set('transactionAsyncLocalStorage', true);
    await mongoose.connect(mongoUri!, {
      dbName: `shopnex_orders_test_${randomUUID().replace(/-/g, '')}`,
      serverSelectionTimeoutMS: 5_000,
      // Supply the OS module directly so Jest's VM can build MongoDB handshake metadata.
      runtimeAdapters: { os },
    });
    // An index build blocks writes made while a transaction is open, so finish them all first.
    await Promise.all(Object.values(mongoose.connection.models).map((model) => model.init()));
  }, 30_000);

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  it('keeps every item added to a cart at the same time', async () => {
    const added = await Promise.all(
      ['CART-A', 'CART-B', 'CART-C'].map((sku) => createProduct(sku)),
    );

    await Promise.all(
      added.map(({ id }) => cartService.addItem(userId, { productId: id, quantity: 1 })),
    );

    await expect(carts.findByUserId(userId)).resolves.toMatchObject({
      itemCount: 3,
      subtotal: 300,
    });
  });

  it('never sells more than the stock', async () => {
    const product = await createProduct('LAST-ONE', 1);

    const results = await Promise.allSettled([placeOrder(product.id), placeOrder(product.id)]);

    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    await expect(products.findById(product.id)).resolves.toMatchObject({ stock: 0 });
  });

  it('lets buyers of one product take turns instead of conflicting', async () => {
    const popular = await createProduct('POPULAR', 8);
    const other = await createProduct('OTHER', 20);
    const retries = async () => (await transactionRetries.get()).values[0].value;
    const before = await retries();
    const placeBoth = (first: string, second: string) =>
      orderService.createOrder(userId, {
        ...orderDetails,
        items: [first, second].map((productId) => ({ productId, quantity: 1 })),
      });

    // The two orders of the products must not make buyers wait for each other forever.
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, (_, i) =>
        i % 2 ? placeBoth(popular.id, other.id) : placeBoth(other.id, popular.id),
      ),
    );

    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(8);
    await expect(products.findById(popular.id)).resolves.toMatchObject({ stock: 0 });
    await expect(products.findById(other.id)).resolves.toMatchObject({ stock: 12 });
    expect((await retries()) - before).toBe(0);
  });

  it('does not undo a sale made while a product is edited', async () => {
    const { id } = await createProduct('EDITED');
    const product = await products.update(id, {
      stock: 10,
      variants: [{ sku: 'EDITED-V1', name: 'V1', price: 100, stock: 10 }],
    });
    const variantId = product!.variants[0].id!;
    const productService = new ProductService(
      products,
      new CategoryRepository(),
      transactions,
      new RedisCacheService(),
    );

    let sold = false;
    const read = products.findById.bind(products);
    jest.spyOn(products, 'findById').mockImplementation(async (productId) => {
      const found = await read(productId);
      if (!sold) {
        sold = true;
        // Outside the edit's transaction, as another request would be.
        await mongoose.connection
          .getClient()
          .db(mongoose.connection.name)
          .collection('products')
          .updateOne({ sku: 'EDITED' }, { $set: { stock: 7, 'variants.0.stock': 7 } });
      }
      return found;
    });

    await productService.updateProduct(id, { variants: [{ id: variantId, price: 90 }] });

    jest.restoreAllMocks();
    await expect(products.findById(id)).resolves.toMatchObject({
      stock: 7,
      variants: [{ id: variantId, price: 90, stock: 7 }],
    });
  });

  it('applies a one-per-customer coupon once, and again after cancelling', async () => {
    const product = await createProduct('COUPON-ITEM');
    await coupons.create({
      code: 'ONCE',
      discountType: 'percentage',
      discountAmount: 10,
      expiryDate: new Date(Date.now() + 86_400_000),
      perUserLimit: 1,
      isActive: true,
    });
    const usedCount = async () => (await coupons.findByCode('ONCE'))?.usedCount;

    const results = await Promise.allSettled([
      placeOrder(product.id, 'once'),
      placeOrder(product.id, 'ONCE'),
    ]);
    const placed = results.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : [],
    );
    expect(placed).toHaveLength(1);
    expect(await usedCount()).toBe(1);

    await orderService.cancelOrder(userId, placed[0].id, {});
    expect(await usedCount()).toBe(0);
    await expect(products.findById(product.id)).resolves.toMatchObject({ stock: 10 });
    await expect(placeOrder(product.id, 'ONCE')).resolves.toMatchObject({ couponCode: 'ONCE' });
  });

  it('reduces only the items a limited coupon names, and remembers it per item', async () => {
    const mug = await createProduct('LIMITED-MUG');
    const lamp = await createProduct('UNLIMITED-LAMP');
    await CouponModel.create({
      code: 'MUG50',
      discountType: 'percentage',
      discountAmount: 50,
      applicableProducts: [mug.id],
      expiryDate: new Date(Date.now() + 86_400_000),
    });

    const placed = await orderService.createOrder(userId, {
      ...orderDetails,
      couponCode: 'MUG50',
      items: [
        { productId: mug.id, quantity: 1 },
        { productId: lamp.id, quantity: 1 },
      ],
    });

    const order = await orders.findById(placed.id);
    expect(order?.discount).toBe(mug.price / 2);
    expect(order?.items.map((item) => item.discount)).toEqual([mug.price / 2, 0]);
  });

  it('lifts the limits of a coupon', async () => {
    const { id } = await coupons.create({
      code: 'LIMITED',
      discountType: 'percentage',
      discountAmount: 10,
      maxDiscountAmount: 5,
      usageLimit: 1,
      perUserLimit: 1,
      expiryDate: new Date(Date.now() + 86_400_000),
      isActive: true,
    });
    const body = updateCouponSchema.shape.body.parse({
      maxDiscountAmount: null,
      usageLimit: null,
      perUserLimit: null,
    });
    await new CouponService(coupons, orders).updateCoupon(id, body);

    const product = await createProduct('LIMITED-ITEM');
    await expect(placeOrder(product.id, 'LIMITED')).resolves.toMatchObject({ discount: 10 });
    await expect(placeOrder(product.id, 'LIMITED')).resolves.toMatchObject({ discount: 10 });
  });

  it('counts coupons that older orders stored as they were typed', async () => {
    const product = await createProduct('LEGACY-ITEM');
    const { id } = await placeOrder(product.id);
    await orders.update(id, { couponCode: 'Legacy10' });

    await expect(orders.countCouponRedemptions(userId, 'LEGACY10')).resolves.toBe(1);
    await expect(orders.countCouponRedemptions(userId, 'LEGACY1')).resolves.toBe(0);

    const plan = await OrderModel.find({ userId, couponCode: 'LEGACY10' })
      .collation(COUPON_COLLATION)
      .explain('queryPlanner');
    expect(JSON.stringify(plan)).toContain('userId_1_createdAt_-1');
  });

  it('lists the newest orders of a customer or status without sorting in memory', async () => {
    for (const filter of [{ userId }, { orderStatus: OrderStatus.PENDING }]) {
      const plan = await OrderModel.find(filter)
        .sort({ createdAt: -1 })
        .limit(10)
        .explain('queryPlanner');
      const stages = JSON.stringify(plan);
      expect(stages).toContain(`${Object.keys(filter)[0]}_1_createdAt_-1`);
      expect(JSON.stringify((plan as any).queryPlanner.winningPlan)).not.toContain('"SORT"');
    }
  });

  it('reports revenue from the index, and the number of orders from metadata', async () => {
    const paid = { paymentStatus: PaymentStatus.PAID, orderStatus: { $ne: OrderStatus.CANCELLED } };
    const explained = await OrderModel.aggregate([
      { $match: paid },
      { $group: { _id: null, revenue: { $sum: '$totalAmount' } } },
    ]).explain('executionStats');
    const plan = JSON.stringify(explained);
    expect(plan).toContain('paymentStatus_1_createdAt_1_orderStatus_1_totalAmount_1');
    expect(plan).toContain('"totalDocsExamined":0');

    const count = jest.spyOn(OrderModel, 'countDocuments');
    const { total } = await orders.findAll({});
    expect(count).not.toHaveBeenCalled();
    expect(total).toBe(await OrderModel.countDocuments());
    await expect(orders.findAll({ status: OrderStatus.CANCELLED })).resolves.toMatchObject({
      total: await OrderModel.countDocuments({ orderStatus: OrderStatus.CANCELLED }),
    });
  });

  it('finds unpaid online orders and delivered products', async () => {
    const product = await createProduct('LOOKUP-ITEM');
    const { id } = await placeOrder(product.id);
    const later = new Date(Date.now() + 60_000);

    expect(await orders.findUnpaidOnlineIds(later, 100)).toContain(id);
    expect(await orders.findUnpaidOnlineIds(later, 100, id)).not.toContain(id);
    expect(await orders.findUnpaidOnlineIds(new Date(0), 100)).toEqual([]);

    await orders.update(id, {
      paymentStatus: PaymentStatus.PAID,
      orderStatus: OrderStatus.PROCESSING,
    });
    expect(await orders.findUnpaidOnlineIds(later, 100)).not.toContain(id);
    await expect(orders.hasDeliveredProduct(userId, product.id)).resolves.toBe(false);

    await orders.update(id, { orderStatus: OrderStatus.DELIVERED });
    await expect(orders.hasDeliveredProduct(userId, product.id)).resolves.toBe(true);
  });
});
