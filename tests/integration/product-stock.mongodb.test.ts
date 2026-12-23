import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import mongoose from 'mongoose';
import { ProductStatus } from '../../src/domain/enums/ProductStatus';
import { ProductRepository } from '../../src/infrastructure/database/repositories/ProductRepository';

const mongoUri = process.env.SHOPNEX_TEST_MONGODB_URI;
const describeWithMongo = mongoUri ? describe : describe.skip;

describeWithMongo('Product stock in MongoDB', () => {
  const repository = new ProductRepository();

  beforeAll(async () => {
    await mongoose.connect(mongoUri!, {
      dbName: `shopnex_stock_test_${randomUUID().replace(/-/g, '')}`,
      serverSelectionTimeoutMS: 5_000,
      // Supply the OS module directly so Jest's VM can build MongoDB handshake metadata.
      runtimeAdapters: { os },
    });
  });

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  it('updates variant and total stock together under concurrent writes', async () => {
    const product = await repository.create({
      name: 'Stock test product',
      slug: 'stock-test-product',
      sku: 'STOCK-TEST',
      price: 10,
      stock: 8,
      status: ProductStatus.PUBLISHED,
      variants: [
        { name: 'Blue', sku: 'STOCK-BLUE', price: 10, stock: 4 },
        { name: 'Red', sku: 'STOCK-RED', price: 10, stock: 4 },
      ],
    });

    await expect(repository.updateStock(product.id, 50, 'invalid')).resolves.toBeNull();
    await expect(repository.findById(product.id)).resolves.toMatchObject({ stock: 8 });

    const [blue, red] = product.variants;
    expect(blue.id).toBeDefined();
    expect(red.id).toBeDefined();
    await Promise.all([
      repository.updateStock(product.id, 2, blue.id),
      repository.updateStock(product.id, 3, red.id),
    ]);

    await expect(repository.findById(product.id)).resolves.toMatchObject({
      stock: 5,
      status: ProductStatus.PUBLISHED,
      variants: [{ stock: 2 }, { stock: 3 }],
    });
  });

  it('keeps the total of a product with variants equal to their stock', async () => {
    const product = await repository.create({
      name: 'Total',
      slug: 'total-test-product',
      sku: 'TOTAL-TEST',
      price: 10,
      stock: 4,
      status: ProductStatus.PUBLISHED,
      variants: [{ name: 'Blue', sku: 'TOTAL-BLUE', price: 10, stock: 4 }],
    });

    await expect(repository.updateStock(product.id, 0)).resolves.toMatchObject({
      stock: 4,
      status: ProductStatus.PUBLISHED,
    });
  });

  it('keeps variant ids when a product is updated, so carts still match', async () => {
    const product = await repository.create({
      name: 'Variant ids',
      slug: 'variant-ids',
      sku: 'VARIANT-IDS',
      price: 10,
      variants: [{ name: 'Blue', sku: 'IDS-BLUE', price: 10, stock: 4 }],
    });

    const updated = await repository.update(product.id, {
      variants: [{ ...product.variants[0], price: 12 }],
    });

    expect(updated!.variants).toEqual([{ ...product.variants[0], price: 12 }]);
  });

  it.each([ProductStatus.DRAFT, ProductStatus.ARCHIVED])(
    'preserves %s when stock changes',
    async (status) => {
      const product = await repository.create({
        name: status,
        slug: status.toLowerCase(),
        sku: status,
        price: 10,
        status,
      });

      await expect(repository.updateStock(product.id, 6, undefined, 2)).resolves.toMatchObject({
        stock: 6,
        lowStockThreshold: 2,
        status,
      });
    },
  );
});
