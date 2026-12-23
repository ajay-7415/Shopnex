import './environment';
// Registers every Mongoose model, so the database gets the indexes production has.
import '../src/container';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { JOB_TYPES } from '../src/application/jobs/jobTypes';
import { CONSTANTS } from '../src/config/constants';
import { JobStatus } from '../src/domain/entities/Job';
import { OrderStatus } from '../src/domain/enums/OrderStatus';
import { PaymentMethod } from '../src/domain/enums/PaymentMethod';
import { PaymentStatus } from '../src/domain/enums/PaymentStatus';
import { ProductStatus } from '../src/domain/enums/ProductStatus';
import { ReviewStatus } from '../src/domain/enums/ReviewStatus';
import { UserRole } from '../src/domain/enums/UserRole';
import { BUYER_PASSWORD, connect, createRandom, numberOptions } from './config';

const { ObjectId } = mongoose.Types;
const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH = 5_000;

const ADJECTIVES = [
  'Classic',
  'Compact',
  'Modern',
  'Rugged',
  'Slim',
  'Premium',
  'Everyday',
  'Vintage',
];
const MATERIALS = ['Leather', 'Cotton', 'Steel', 'Walnut', 'Ceramic', 'Linen', 'Aluminium', 'Wool'];
const NOUNS = [
  'Backpack',
  'Lamp',
  'Chair',
  'Jacket',
  'Kettle',
  'Notebook',
  'Headphones',
  'Watch',
  'Blanket',
  'Bottle',
  'Keyboard',
  'Wallet',
  'Mug',
  'Rug',
  'Speaker',
  'Tent',
];
const TAGS = ['new', 'sale', 'gift', 'eco', 'travel', 'home', 'office', 'outdoor'];
const DESCRIPTION =
  'Made for daily use and built to last. Easy to clean, simple to store and backed by a two year guarantee. ' +
  'Ships in recycled packaging with a care guide. Colours may vary slightly from the photographs.';

const ORDER_STATES = [
  { orderStatus: OrderStatus.DELIVERED, paymentStatus: PaymentStatus.PAID, share: 0.7 },
  { orderStatus: OrderStatus.SHIPPED, paymentStatus: PaymentStatus.PAID, share: 0.1 },
  { orderStatus: OrderStatus.PROCESSING, paymentStatus: PaymentStatus.PAID, share: 0.08 },
  { orderStatus: OrderStatus.PENDING, paymentStatus: PaymentStatus.PENDING, share: 0.04 },
  { orderStatus: OrderStatus.CANCELLED, paymentStatus: PaymentStatus.PENDING, share: 0.08 },
];

const random = createRandom(20_260_101);
const now = Date.now();

/** Inserts generated documents without holding all of them in memory. */
async function insert<T extends object>(
  collection: string,
  count: number,
  build: (index: number) => T,
): Promise<void> {
  const target = mongoose.connection.collection(collection);
  for (let start = 0; start < count; start += BATCH) {
    const size = Math.min(BATCH, count - start);
    await target.insertMany(Array.from({ length: size }, (_, offset) => build(start + offset)));
  }
  console.log(`  ${collection}: ${count}`);
}

const timestamps = (maxAgeDays: number) => {
  const createdAt = new Date(now - Math.floor(random.next() * maxAgeDays * DAY_MS));
  return { createdAt, updatedAt: createdAt };
};

async function seed(): Promise<void> {
  const size = numberOptions({ products: 50_000, orders: 100_000, users: 5_000, reviews: 100_000 });
  const db = await connect();
  const started = Date.now();
  await db.dropDatabase();
  console.log(`Seeding ${db.databaseName}`);

  const roots = Array.from({ length: 10 }, () => new ObjectId());
  const leaves = Array.from({ length: 200 }, () => new ObjectId());
  await insert('categories', roots.length + leaves.length, (i) => {
    const isRoot = i < roots.length;
    return {
      _id: isRoot ? roots[i] : leaves[i - roots.length],
      name: `Category ${i}`,
      slug: `category-${i}`,
      parentId: isRoot ? null : roots[i % roots.length],
      level: isRoot ? 0 : 1,
      isActive: true,
      displayOrder: i,
      ...timestamps(700),
    };
  });

  // Every buyer has the same password, hashed once with the cost the API uses.
  const password = await bcrypt.hash(BUYER_PASSWORD, CONSTANTS.PASSWORD.SALT_ROUNDS);
  const userIds = Array.from({ length: size.users }, () => new ObjectId());
  await insert('users', size.users, (i) => ({
    _id: userIds[i],
    email: `buyer${i}@example.invalid`,
    password,
    firstName: 'Buyer',
    lastName: String(i),
    role: i === 0 ? UserRole.ADMIN : UserRole.CUSTOMER,
    isActive: true,
    isEmailVerified: true,
    addresses: [],
    loginAttempts: 0,
    lockUntil: null,
    ...timestamps(700),
  }));

  /** What orders and reviews need to know about each product. */
  const catalog: { _id: mongoose.Types.ObjectId; name: string; sku: string; price: number }[] = [];
  await insert('products', size.products, (i) => {
    const name = `${random.pick(ADJECTIVES)} ${random.pick(MATERIALS)} ${random.pick(NOUNS)} ${1000 + i}`;
    const price = 5 + random.int(49_500) / 100;
    const sku = `SKU-${i}`;
    const isSoldOut = random.next() < 0.05;
    // Plentiful, so repeated runs measure checkout and not empty shelves.
    const stock = isSoldOut ? 0 : 100_000;
    const variants =
      i % 10 < 3
        ? ['S', 'M', 'L'].map((size) => ({
            _id: new ObjectId(),
            sku: `${sku}-${size}`,
            name: size,
            price,
            stock,
            attributes: { size },
          }))
        : [];
    const _id = new ObjectId();
    catalog.push({ _id, name, sku, price });
    return {
      _id,
      name,
      slug: `product-${i}`,
      sku,
      description: `${name}. ${DESCRIPTION}`,
      shortDescription: name,
      price,
      costPrice: Math.round(price * 60) / 100,
      stock: variants.length > 0 ? stock * variants.length : stock,
      lowStockThreshold: 5,
      status:
        random.next() < 0.05
          ? ProductStatus.DRAFT
          : isSoldOut
            ? ProductStatus.OUT_OF_STOCK
            : ProductStatus.PUBLISHED,
      categoryId: random.pick(leaves),
      tags: [random.pick(TAGS), random.pick(TAGS)],
      images: [
        `https://img.example.invalid/${i}-front.jpg`,
        `https://img.example.invalid/${i}-side.jpg`,
      ],
      variants,
      attributes: { origin: 'EU' },
      averageRating: random.int(51) / 10,
      reviewCount: random.int(300),
      isFeatured: i % 100 === 0,
      isActive: random.next() > 0.02,
      ...timestamps(700),
    };
  });

  await insert('orders', size.orders, (i) => {
    const dates = timestamps(365);
    const items = Array.from({ length: 1 + random.int(4) }, () => {
      const { _id, name, sku, price } = catalog[random.skewed(catalog.length)];
      const quantity = 1 + random.int(3);
      return {
        productId: _id,
        variantId: null,
        name,
        sku,
        price,
        quantity,
        itemTotal: price * quantity,
      };
    });
    const totalAmount = items.reduce((sum, { itemTotal }) => sum + itemTotal, 0);
    let share = random.next();
    const state =
      ORDER_STATES.find((candidate) => (share -= candidate.share) < 0) ?? ORDER_STATES[0];
    return {
      orderNumber: `ORD-SEED-${i}`,
      userId: random.pick(userIds),
      items,
      shippingAddress: {
        fullName: 'Load Test',
        phone: '2025550100',
        addressLine1: '100 Test Street',
        city: 'Washington',
        state: 'DC',
        postalCode: '20001',
        country: 'US',
      },
      paymentMethod: i % 3 === 0 ? PaymentMethod.CASH_ON_DELIVERY : PaymentMethod.STRIPE,
      paymentStatus: state.paymentStatus,
      orderStatus: state.orderStatus,
      subtotal: totalAmount,
      discount: 0,
      couponCode: null,
      shippingFee: 0,
      tax: 0,
      totalAmount,
      trackingNumber: null,
      notes: null,
      statusHistory: [{ status: state.orderStatus, comment: 'Seeded', changedAt: dates.createdAt }],
      ...dates,
    };
  });

  // Each step moves on by one product, and by one user once every product had its turn.
  await insert('reviews', size.reviews, (i) => ({
    productId: catalog[i % Math.min(2_000, catalog.length)]._id,
    userId: userIds[Math.floor(i / 2_000) % userIds.length],
    userName: 'Buyer',
    rating: 1 + random.int(5),
    title: 'Does the job',
    comment: DESCRIPTION,
    status: random.next() < 0.95 ? ReviewStatus.APPROVED : ReviewStatus.PENDING,
    isVerifiedPurchase: true,
    ...timestamps(365),
  }));

  // A week of finished emails: what the queue holds before MongoDB removes them.
  await insert('jobs', Math.round(size.orders / 5), (i) => {
    const dates = timestamps(6);
    return {
      type: JOB_TYPES.ORDER_CONFIRMATION_EMAIL,
      payload: {},
      status: i % 1_000 === 0 ? JobStatus.DEAD : JobStatus.COMPLETED,
      attempts: 1,
      maxAttempts: 5,
      runAt: dates.createdAt,
      lockedUntil: null,
      lastError: null,
      dedupeKey: null,
      completedAt: dates.createdAt,
      ...dates,
    };
  });

  for (const model of Object.values(mongoose.models)) await model.createIndexes();
  console.log(`Done in ${Math.round((Date.now() - started) / 1000)} s`);
}

seed()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
