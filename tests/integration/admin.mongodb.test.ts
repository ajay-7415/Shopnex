import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import mongoose from 'mongoose';
import { OrderStatus } from '../../src/domain/enums/OrderStatus';
import { PaymentStatus } from '../../src/domain/enums/PaymentStatus';
import { ReviewStatus } from '../../src/domain/enums/ReviewStatus';
import { OrderModel } from '../../src/infrastructure/database/models/OrderModel';
import { ProductModel } from '../../src/infrastructure/database/models/ProductModel';
import { ReviewModel } from '../../src/infrastructure/database/models/ReviewModel';
import { UserModel } from '../../src/infrastructure/database/models/UserModel';
import { AnalyticsRepository } from '../../src/infrastructure/database/repositories/AnalyticsRepository';

const mongoUri = process.env.SHOPNEX_TEST_MONGODB_URI;
const describeWithMongo = mongoUri ? describe : describe.skip;

describeWithMongo('Admin pages in MongoDB', () => {
  beforeAll(async () => {
    await mongoose.connect(mongoUri!, {
      dbName: `shopnex_admin_test_${randomUUID().replace(/-/g, '')}`,
      serverSelectionTimeoutMS: 5_000,
      // Supply the OS module directly so Jest's VM can build MongoDB handshake metadata.
      runtimeAdapters: { os },
    });
    await Promise.all([OrderModel, ProductModel, ReviewModel, UserModel].map((m) => m.init()));
  }, 60_000);

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  it.each([
    ['products', () => ProductModel.find()],
    ['users', () => UserModel.find()],
    ['reviews waiting for approval', () => ReviewModel.find({ status: ReviewStatus.PENDING })],
  ])('lists the newest %s without sorting in memory', async (_name, find) => {
    const plan = await find().sort({ createdAt: -1 }).limit(20).explain('queryPlanner');

    expect(JSON.stringify(plan)).toContain('"IXSCAN"');
    expect(JSON.stringify(plan)).not.toMatch(/"stage":"(SORT|COLLSCAN)"/);
  });

  it('reports the share of each order status without loading the orders', async () => {
    const statuses = [
      OrderStatus.DELIVERED,
      OrderStatus.DELIVERED,
      OrderStatus.PENDING,
      OrderStatus.DELIVERED,
    ];
    await OrderModel.collection.insertMany(
      statuses.map((orderStatus, i) => ({
        orderNumber: `ORD-${i}`,
        orderStatus,
        paymentStatus: PaymentStatus.PAID,
        createdAt: new Date(),
      })) as never[],
    );
    const aggregate = jest.spyOn(OrderModel, 'aggregate');

    const shares = await new AnalyticsRepository().getOrderStatusDistribution();

    expect(shares).toHaveLength(2);
    expect(shares).toEqual(
      expect.arrayContaining([
        { status: OrderStatus.DELIVERED, count: 3, percentage: 75 },
        { status: OrderStatus.PENDING, count: 1, percentage: 25 },
      ]),
    );
    const pipeline = aggregate.mock.calls[0][0];
    const plan = JSON.stringify(await OrderModel.aggregate(pipeline).explain('queryPlanner'));
    expect(plan).toContain('"IXSCAN"');
    expect(plan).not.toMatch(/"stage":"(FETCH|COLLSCAN)"/);
  });
});
