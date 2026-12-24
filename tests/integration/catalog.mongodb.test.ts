import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import mongoose from 'mongoose';
import { ReviewService } from '../../src/application/services/ReviewService';
import { WishlistService } from '../../src/application/services/WishlistService';
import { ProductStatus, STOREFRONT_PRODUCT_STATUSES } from '../../src/domain/enums/ProductStatus';
import { IProduct } from '../../src/domain/entities/Product';
import { updateProductSchema } from '../../src/presentation/validators/product.validator';
import { ProductModel } from '../../src/infrastructure/database/models/ProductModel';
import { CategoryRepository } from '../../src/infrastructure/database/repositories/CategoryRepository';
import { ProductRepository } from '../../src/infrastructure/database/repositories/ProductRepository';
import { ReviewRepository } from '../../src/infrastructure/database/repositories/ReviewRepository';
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

  it('counts the products shoppers can see in each category', async () => {
    const categories = new CategoryRepository();
    const lamps = await categories.create({ name: 'Lamps', slug: 'lamps' });
    const chairs = await categories.create({ name: 'Chairs', slug: 'chairs' });
    await createProduct('LAMP-1', { categoryId: lamps.id });
    await createProduct('LAMP-2', { categoryId: lamps.id, status: ProductStatus.OUT_OF_STOCK });
    await createProduct('LAMP-3', { categoryId: lamps.id, status: ProductStatus.DRAFT });
    await createProduct('LAMP-4', { categoryId: lamps.id, isActive: false });
    await createProduct('CHAIR-1', { categoryId: chairs.id });

    const counts = await categories.countProducts();
    expect(counts.get(lamps.id)).toBe(2);
    expect(counts.get(chairs.id)).toBe(1);
  });

  it.each([
    ['newest', {}, { createdAt: -1 }],
    ['top rated', {}, { averageRating: -1 }],
    ['cheapest', {}, { price: 1 }],
    ['alphabetical', {}, { name: 1 }],
    ['newest in a category', { categoryId: new mongoose.Types.ObjectId() }, { createdAt: -1 }],
    ['featured', { isFeatured: true }, { createdAt: -1 }],
  ] as const)('lists %s products without sorting in memory', async (_name, filter, sort) => {
    await ProductModel.init();
    const plan = await ProductModel.find({
      ...filter,
      status: { $in: STOREFRONT_PRODUCT_STATUSES },
      isActive: true,
    })
      .sort(sort)
      .limit(20)
      .explain('queryPlanner');

    const { winningPlan } = (plan as any).queryPlanner;
    expect(JSON.stringify(winningPlan)).toContain('"SORT_MERGE"');
    expect(JSON.stringify(winningPlan)).not.toMatch(/"(SORT|COLLSCAN)"/);
  });

  it('returns plain products, with defaults for fields that old records lack', async () => {
    const variant = { sku: 'PLAIN-S', name: 'S', price: 9, stock: 5, attributes: { size: 'S' } };
    const created = await createProduct('PLAIN', {
      attributes: { origin: 'EU' },
      variants: [variant],
    });
    const { insertedId } = await ProductModel.collection.insertOne({
      name: 'Old',
      slug: 'old',
      sku: 'OLD',
      price: 1,
      stock: 1,
    } as never);

    const found = await products.findById(created.id);
    expect(found).toEqual(created);
    expect(found).toMatchObject({
      categoryId: null,
      attributes: { origin: 'EU' },
      variants: [{ ...variant, id: expect.any(String) }],
    });
    expect(JSON.stringify(found)).not.toMatch(/"_id"|"__v"/);
    await expect(products.findById(String(insertedId))).resolves.toEqual({
      id: String(insertedId),
      name: 'Old',
      slug: 'old',
      sku: 'OLD',
      price: 1,
      stock: 1,
      status: ProductStatus.DRAFT,
      lowStockThreshold: 5,
      categoryId: null,
      tags: [],
      images: [],
      variants: [],
      attributes: {},
      averageRating: 0,
      reviewCount: 0,
      isFeatured: false,
      isActive: true,
    });
  });

  it('updates products without deprecation warnings, which print on every write', async () => {
    const warn = jest.spyOn(process, 'emitWarning');
    const { id } = await createProduct('QUIET');

    await products.update(id, { name: 'Quiet' });
    await products.updateStock(id, 3);

    expect(warn).not.toHaveBeenCalled();
  });

  it('finds every active product at or below its low stock threshold', async () => {
    const low = await createProduct('LOW-1', { stock: 2, lowStockThreshold: 2 });
    await createProduct('LOW-2', { stock: 3, lowStockThreshold: 2 });
    await createProduct('LOW-3', { stock: 0, isActive: false });

    const found = await products.findLowStock();

    const skus = found.map(({ sku }) => sku);
    expect(skus).toContain('LOW-1');
    expect(skus).not.toContain('LOW-2');
    expect(skus).not.toContain('LOW-3');
    expect(found.find(({ sku }) => sku === 'LOW-1')).toEqual({
      id: low.id,
      name: 'LOW-1',
      sku: 'LOW-1',
      stock: 2,
      lowStockThreshold: 2,
      price: 10,
      isActive: true,
    });
  });

  it('updates the rating of a product when it is reviewed', async () => {
    const reviews = new ReviewService(new ReviewRepository(), products, {
      hasDeliveredProduct: async () => true,
    });
    const { id } = await createProduct('RATED');
    const review = (rating: number) => ({ rating, title: 'Title', comment: 'A long comment' });

    await reviews.createReview(id, userId, 'Casey', review(5));
    await reviews.createReview(id, '507f1f77bcf86cd799439012', 'Avery', review(4));

    await expect(products.findById(id)).resolves.toMatchObject({
      averageRating: 4.5,
      reviewCount: 2,
    });
  });

  it('counts search results, on full, last and empty pages', async () => {
    for (let i = 1; i <= 5; i++) await createProduct(`SEARCH-${i}`, { tags: ['findable'] });
    const count = jest.spyOn(ProductModel, 'countDocuments');
    const search = async (page: number, term = 'findable') => {
      count.mockClear();
      const { products: found, total } = await products.findAll({ search: term, page, limit: 2 });
      return { found: found.length, total, counted: count.mock.calls.length };
    };

    await expect(search(1)).resolves.toEqual({ found: 2, total: 5, counted: 1 });
    await expect(search(3)).resolves.toEqual({ found: 1, total: 5, counted: 0 });
    await expect(search(9)).resolves.toEqual({ found: 0, total: 5, counted: 1 });
    await expect(search(1, 'nothing')).resolves.toEqual({ found: 0, total: 0, counted: 0 });
  });

  it('removes optional prices that are cleared', async () => {
    const { id } = await createProduct('CLEARED', { compareAtPrice: 20, costPrice: 5 });

    const body = updateProductSchema.shape.body.parse({ compareAtPrice: null, costPrice: null });
    const updated = await products.update(id, body as Partial<IProduct>);

    expect(updated).not.toHaveProperty('compareAtPrice');
    expect(updated).not.toHaveProperty('costPrice');
    expect(updated!.price).toBe(10);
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
