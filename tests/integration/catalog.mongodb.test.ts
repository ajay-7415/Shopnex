import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import mongoose from 'mongoose';
import { WishlistService } from '../../src/application/services/WishlistService';
import { ProductStatus } from '../../src/domain/enums/ProductStatus';
import { ProductRepository } from '../../src/infrastructure/database/repositories/ProductRepository';
import { WishlistRepository } from '../../src/infrastructure/database/repositories/WishlistRepository';

const mongoUri = process.env.SHOPNEX_TEST_MONGODB_URI;
const describeWithMongo = mongoUri ? describe : describe.skip;

describeWithMongo('Catalog in MongoDB', () => {
  const userId = '507f1f77bcf86cd799439011';
  const products = new ProductRepository();

  const createProduct = (sku: string, overrides = {}) =>
    products.create({
      name: sku,
      slug: sku.toLowerCase(),
      sku,
      price: 10,
      stock: 5,
      status: ProductStatus.PUBLISHED,
      isActive: true,
      ...overrides,
    });

  beforeAll(async () => {
    await mongoose.connect(mongoUri!, {
      dbName: `shopnex_catalog_test_${randomUUID().replace(/-/g, '')}`,
      serverSelectionTimeoutMS: 5_000,
      // Supply the OS module directly so Jest's VM can build MongoDB handshake metadata.
      runtimeAdapters: { os },
    });
  }, 30_000);

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  it('keeps the id of a deleted product in a wishlist, so it can be removed', async () => {
    const wishlists = new WishlistRepository();
    const service = new WishlistService(wishlists, products, {} as never);
    const kept = await createProduct('KEPT');
    const deleted = await createProduct('DELETED');
    await wishlists.addItem(userId, kept.id);
    await wishlists.addItem(userId, deleted.id);
    await products.delete(deleted.id);

    const { items } = await service.getWishlist(userId);
    expect(items).toMatchObject([
      { productId: kept.id, product: { id: kept.id, name: 'KEPT', stock: 5 } },
      { productId: deleted.id, product: undefined },
    ]);

    const remaining = await service.removeFromWishlist(userId, deleted.id);
    expect(remaining.itemCount).toBe(1);
  });
});
