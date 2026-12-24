import jwt from 'jsonwebtoken';
import { UserRole } from '../src/domain/enums/UserRole';
import { ProductStatus } from '../src/domain/enums/ProductStatus';
import { PaymentMethod } from '../src/domain/enums/PaymentMethod';
import type mongoose from 'mongoose';
import { LoadClient } from './client';
import { BUYER_PASSWORD, Random } from './config';
import { apiEnvironment } from './environment';

interface Item {
  productId: string;
  variantId?: string;
}

/** Real ids from the seeded database for the simulated visitors to use. */
export interface Fixtures {
  categoryIds: string[];
  items: Item[];
  buyers: { email: string; token: string }[];
  adminToken: string;
}

export interface Visitor {
  client: LoadClient;
  fixtures: Fixtures;
  random: Random;
  /** Position among the visitors running at the same time. Each has their own account and cart. */
  index: number;
}

export interface Scenario {
  description: string;
  /** Overrides the number of concurrent visitors. */
  visitors?: number;
  visit: (visitor: Visitor) => Promise<unknown>;
}

export async function loadFixtures(db: mongoose.mongo.Db): Promise<Fixtures> {
  const [categories, products, users] = await Promise.all([
    db.collection('categories').find({ level: 1 }).project({ _id: 1 }).toArray(),
    db
      .collection('products')
      .find({ status: ProductStatus.PUBLISHED, isActive: true })
      .sort({ slug: 1 })
      .limit(5_000)
      .project({ 'variants._id': 1 })
      .toArray(),
    db.collection('users').find().sort({ _id: 1 }).limit(1_000).toArray(),
  ]);
  if (products.length === 0) throw new Error('Run `npm run loadtest:seed` first');

  const accounts = users.map((user) => ({
    email: user.email as string,
    role: user.role as string,
    token: jwt.sign(
      { id: String(user._id), email: user.email, role: user.role, tokenUse: 'access' },
      apiEnvironment.JWT_SECRET,
      { expiresIn: '2h' },
    ),
  }));
  const admin = accounts.find(({ role }) => role === UserRole.ADMIN);
  if (!admin) throw new Error('The seeded data has no admin');
  return {
    categoryIds: categories.map(({ _id }) => String(_id)),
    items: products.map(({ _id, variants }) => ({
      productId: String(_id),
      ...(variants?.[0] && { variantId: String(variants[0]._id) }),
    })),
    buyers: accounts.filter(({ role }) => role !== UserRole.ADMIN),
    adminToken: admin.token,
  };
}

const SORTS = [
  '',
  '&sortBy=price&sortOrder=asc',
  '&sortBy=averageRating&sortOrder=desc',
  '&sortBy=createdAt&sortOrder=desc',
];
/** Common words, exact names, a SKU, a phrase and a word no product has. */
const SEARCHES = ['leather', 'backpack', 'walnut lamp', 'lea', 'SKU-4321', '31337', 'zeppelin'];

const SHIPPING_ADDRESS = {
  fullName: 'Load Test',
  phone: '2025550100',
  addressLine1: '100 Test Street',
  city: 'Washington',
  state: 'DC',
  postalCode: '20001',
  country: 'US',
};

const popularItem = ({ fixtures, random }: Visitor): Item =>
  fixtures.items[random.skewed(fixtures.items.length)];

const buyerOf = ({ fixtures, index }: Visitor) => fixtures.buyers[index % fixtures.buyers.length];

async function browse(visitor: Visitor): Promise<void> {
  const { client, fixtures, random } = visitor;
  const page = 1 + random.skewed(10);
  await client.call('list', `/products?limit=20&page=${page}${random.pick(SORTS)}`);
  const categoryId = random.pick(fixtures.categoryIds);
  await client.call('list in category', `/products?limit=20&categoryId=${categoryId}`);
}

async function viewProduct(visitor: Visitor): Promise<void> {
  const { productId } = popularItem(visitor);
  await visitor.client.call('product', `/products/${productId}`);
  await visitor.client.call('product reviews', `/reviews/products/${productId}`);
}

async function search({ client, random }: Visitor): Promise<void> {
  await client.call(
    'search',
    `/products?limit=20&search=${encodeURIComponent(random.pick(SEARCHES))}`,
  );
}

async function useCart(visitor: Visitor): Promise<void> {
  const { client } = visitor;
  const { token } = buyerOf(visitor);
  const item = popularItem(visitor);
  await client.call('add to cart', '/cart/items', {
    method: 'POST',
    token,
    body: { ...item, quantity: 1 },
  });
  await client.call('view cart', '/cart', { token });
  const variant = item.variantId ? `?variantId=${item.variantId}` : '';
  await client.call('remove from cart', `/cart/items/${item.productId}${variant}`, {
    method: 'DELETE',
    token,
  });
}

async function placeOrder(visitor: Visitor, items: Item[]): Promise<void> {
  await visitor.client.call('checkout', '/orders', {
    method: 'POST',
    token: buyerOf(visitor).token,
    body: {
      items: items.map((item) => ({ ...item, quantity: 1 })),
      paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
      shippingAddress: SHIPPING_ADDRESS,
    },
  });
}

/** Three different products from anywhere in the catalogue, so buyers rarely collide. */
function basket({ fixtures, random }: Visitor): Item[] {
  const first = random.int(fixtures.items.length);
  return [0, 1, 2].map((step) => fixtures.items[(first + step * 7) % fixtures.items.length]);
}

async function shop(visitor: Visitor): Promise<void> {
  const chance = visitor.random.next();
  if (chance < 0.4) return browse(visitor);
  if (chance < 0.8) return viewProduct(visitor);
  if (chance < 0.9) return search(visitor);
  if (chance < 0.97) return useCart(visitor);
  return placeOrder(visitor, basket(visitor));
}

export const SCENARIOS: Record<string, Scenario> = {
  browse: { description: 'Product lists by date, price, rating and category', visit: browse },
  'deep-pages': {
    description: 'Pages 500 to 2,000 of the product list, as a crawler reads them',
    visit: ({ client, random }) =>
      client.call('deep page', `/products?limit=20&page=${500 + random.int(1_500)}`),
  },
  search: { description: 'Common, rare, partial and unknown search terms', visit: search },
  product: { description: 'Product page and its reviews', visit: viewProduct },
  cart: { description: 'Add to, view and remove from the cart', visit: useCart },
  checkout: {
    description: 'Cash on delivery orders of three products each',
    visit: (visitor) => placeOrder(visitor, basket(visitor)),
  },
  'flash-sale': {
    description: 'Every buyer orders the same product at the same time',
    visit: (visitor) => placeOrder(visitor, [visitor.fixtures.items[0]]),
  },
  'sign-in': {
    description: 'Four visitors sign in without pause while the rest view products',
    visit: async (visitor) => {
      if (visitor.index >= 4) return viewProduct(visitor);
      const { random, client } = visitor;
      const address = [10, random.int(256), random.int(256), random.int(256)].join('.');
      await client.call('sign in', '/auth/login', {
        method: 'POST',
        body: { email: buyerOf(visitor).email, password: BUYER_PASSWORD },
        headers: { 'x-forwarded-for': address },
      });
    },
  },
  admin: {
    description: 'Dashboard, order list and stock alerts',
    visitors: 2,
    visit: async ({ client, fixtures: { adminToken: token } }) => {
      await client.call('admin overview', '/analytics/overview', { token });
      await client.call('admin sales', '/analytics/sales', { token });
      await client.call('admin top products', '/analytics/top-products', { token });
      await client.call('admin order status', '/analytics/order-status', { token });
      await client.call('admin orders', '/orders/admin/all?limit=20', { token });
      await client.call('admin reviews', '/reviews/admin?status=PENDING', { token });
      await client.call('admin users', '/users?limit=20', { token });
      await client.call('admin low stock', '/inventory?lowStockOnly=true&limit=20', { token });
      await client.call('admin job stats', '/jobs/stats', { token });
    },
  },
  mixed: {
    description: '40% browse, 40% product pages, 10% search, 7% cart, 3% checkout',
    visit: shop,
  },
};
