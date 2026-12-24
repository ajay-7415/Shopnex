import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { ITransactionRunner } from '../../src/application/interfaces/ITransactionRunner';
import { IProductRepository } from '../../src/application/interfaces/IProductRepository';
import { ICategoryRepository } from '../../src/application/interfaces/ICategoryRepository';
import { UserRole } from '../../src/domain/enums/UserRole';
import { IProduct } from '../../src/domain/entities/Product';
import { ProductStatus } from '../../src/domain/enums/ProductStatus';
import { env } from '../../src/config/env';

describe('Product Endpoints (Integration Tests)', () => {
  let app: express.Application;
  let mockProductRepo: jest.Mocked<IProductRepository>;
  let mockCategoryRepo: jest.Mocked<ICategoryRepository>;

  const mockProduct: IProduct = {
    id: '507f1f77bcf86cd799439001',
    name: 'Mechanical Gaming Keyboard',
    slug: 'mechanical-gaming-keyboard',
    sku: 'SKU-KEYBOARD-RGB',
    description: 'RGB Mechanical Keyboard',
    shortDescription: 'Gaming Keyboard',
    price: 129.99,
    compareAtPrice: 149.99,
    costPrice: 60.0,
    stock: 25,
    lowStockThreshold: 5,
    status: ProductStatus.PUBLISHED,
    categoryId: '507f1f77bcf86cd799439099',
    tags: ['gaming', 'keyboard', 'rgb'],
    images: ['https://example.com/keyboard.jpg'],
    variants: [],
    attributes: { switch: 'Cherry MX Red' },
    averageRating: 4.9,
    reviewCount: 45,
    isFeatured: true,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const customerToken = jwt.sign(
    { id: '507f1f77bcf86cd799439011', email: 'customer@example.com', role: UserRole.CUSTOMER },
    env.JWT_SECRET,
    { expiresIn: '15m' },
  );

  const adminToken = jwt.sign(
    { id: '507f1f77bcf86cd799439022', email: 'admin@example.com', role: UserRole.ADMIN },
    env.JWT_SECRET,
    { expiresIn: '15m' },
  );

  beforeAll(() => {
    mockProductRepo = {
      create: jest.fn(),
      findById: jest.fn(),
      findBySlug: jest.fn(),
      findBySku: jest.fn(),
      findAll: jest.fn(),
      findLowStock: jest.fn(),
      findFeatured: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      updateStock: jest.fn(),
      existsBySlug: jest.fn(),
      existsBySku: jest.fn(),
    };

    mockCategoryRepo = {
      create: jest.fn(),
      findById: jest.fn(),
      findBySlug: jest.fn(),
      findAll: jest.fn(),
      findAllRaw: jest.fn(),
      findChildren: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      existsBySlug: jest.fn(),
      countProducts: jest.fn(),
      updateChildrenParent: jest.fn(),
      updateChildrenLevel: jest.fn(),
    };

    container.registerInstance('IProductRepository', mockProductRepo);
    container.registerInstance<ITransactionRunner>('ITransactionRunner', {
      run: (operation) => operation(),
    });
    container.registerInstance('ICategoryRepository', mockCategoryRepo);
    app = createApp();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Public Endpoints', () => {
    it('lets caches keep public products, but no error or admin response', async () => {
      mockProductRepo.findById.mockResolvedValueOnce(mockProduct).mockResolvedValueOnce(null);
      const url = `/api/v1/products/${mockProduct.id}`;

      const found = await request(app).get(url).expect(200);
      expect(found.headers['cache-control']).toBe('public, max-age=30');
      const missing = await request(app).get(url).expect(404);
      expect(missing.headers['cache-control']).toBe('no-store');

      mockProductRepo.findById.mockResolvedValue(mockProduct);
      const admin = await request(app)
        .get(`/api/v1/products/admin/${mockProduct.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(admin.headers['cache-control']).toBe('private, no-cache');
    });

    it('compresses large responses for clients that accept it', async () => {
      const products = Array.from({ length: 20 }, () => mockProduct);
      mockProductRepo.findAll.mockResolvedValue({ products, total: 20 });

      const get = (encoding: string) =>
        request(app).get('/api/v1/products').set('Accept-Encoding', encoding).expect(200);
      const plain = await get('identity');
      const gzipped = await get('gzip');

      expect(plain.headers['content-encoding']).toBeUndefined();
      expect(gzipped.headers['content-encoding']).toBe('gzip');
      expect(gzipped.headers.vary).toContain('Accept-Encoding');
      expect(gzipped.body).toEqual(plain.body);

      const product = { ...mockProduct, description: 'x'.repeat(2000) };
      mockProductRepo.findAll.mockResolvedValue({ products: [product], total: 1 });
      expect((await get('gzip')).headers['content-encoding']).toBeUndefined();
    });

    it('GET /api/v1/products should return paginated list of products', async () => {
      mockProductRepo.findAll.mockResolvedValue({
        products: [mockProduct],
        total: 1,
      });

      const res = await request(app).get('/api/v1/products?page=1&limit=10');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.meta.total).toBe(1);
      expect(res.body.data[0]).not.toHaveProperty('costPrice');
    });

    it('GET /api/v1/products/featured should return featured products', async () => {
      mockProductRepo.findFeatured.mockResolvedValue([mockProduct]);

      const res = await request(app).get('/api/v1/products/featured');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]).not.toHaveProperty('costPrice');
    });

    it.each(['costPrice', '$where', 'variants'])('refuses to sort by %s', async (sortBy) => {
      await request(app).get('/api/v1/products').query({ sortBy }).expect(400);
    });

    it('sorts by a public field', async () => {
      mockProductRepo.findAll.mockResolvedValue({ products: [], total: 0 });
      await request(app).get('/api/v1/products?sortBy=price&sortOrder=asc').expect(200);
      expect(mockProductRepo.findAll).toHaveBeenLastCalledWith(
        expect.objectContaining({ sortBy: 'price', sortOrder: 'asc' }),
        expect.any(Function),
      );
    });

    it.each([
      ['1000000', 100],
      ['0', 1],
      ['abc', 20],
    ])('bounds the featured limit %s', async (limit, expected) => {
      mockProductRepo.findFeatured.mockResolvedValue([]);
      await request(app).get('/api/v1/products/featured').query({ limit }).expect(200);
      expect(mockProductRepo.findFeatured).toHaveBeenLastCalledWith(expected);
    });

    it('GET /api/v1/products/:id should return product by ID', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);

      const res = await request(app).get(`/api/v1/products/${mockProduct.id}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Mechanical Gaming Keyboard');
      expect(res.body.data).not.toHaveProperty('costPrice');
    });

    it('GET /api/v1/products/slug/:slug should return product by slug', async () => {
      mockProductRepo.findBySlug.mockResolvedValue(mockProduct);

      const res = await request(app).get('/api/v1/products/slug/mechanical-gaming-keyboard');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.slug).toBe('mechanical-gaming-keyboard');
      expect(res.body.data).not.toHaveProperty('costPrice');
    });

    it('keeps storefront filtering enabled for public search', async () => {
      mockProductRepo.findAll.mockResolvedValue({ products: [], total: 0 });

      const res = await request(app).get('/api/v1/products?isActive=false&status=DRAFT');

      expect(res.status).toBe(200);
      expect(mockProductRepo.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ storefrontOnly: true, status: ProductStatus.DRAFT }),
        undefined,
      );
    });

    it('keeps drafts and inactive products out of storefront details', async () => {
      mockProductRepo.findById.mockResolvedValue({ ...mockProduct, status: ProductStatus.DRAFT });
      mockProductRepo.findBySlug.mockResolvedValue({ ...mockProduct, isActive: false });

      await request(app).get(`/api/v1/products/${mockProduct.id}`).expect(404);
      await request(app).get(`/api/v1/products/slug/${mockProduct.slug}`).expect(404);
    });
  });

  describe('Admin Endpoints', () => {
    const draft = { ...mockProduct, status: ProductStatus.DRAFT, costPrice: 40 };

    it('GET /api/v1/products/admin/all lists drafts with their cost to admins', async () => {
      mockProductRepo.findAll.mockResolvedValue({ products: [draft], total: 1 });

      const res = await request(app)
        .get('/api/v1/products/admin/all?status=DRAFT')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(res.body.data[0]).toMatchObject({ status: 'DRAFT', costPrice: 40 });
      const query = mockProductRepo.findAll.mock.calls[0][0];
      expect(query.status).toBe('DRAFT');
      expect(query.storefrontOnly).toBeUndefined();
    });

    it('GET /api/v1/products/admin/:id shows a draft that the storefront hides', async () => {
      mockProductRepo.findById.mockResolvedValue(draft);

      await request(app).get(`/api/v1/products/${draft.id}`).expect(404);
      const res = await request(app)
        .get(`/api/v1/products/admin/${draft.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(res.body.data.costPrice).toBe(40);
    });

    it.each(['all', 'some-id'])('keeps customers out of /products/admin/%s', async (path) => {
      await request(app).get(`/api/v1/products/admin/${path}`).expect(401);
      await request(app)
        .get(`/api/v1/products/admin/${path}`)
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(403);
    });

    it('POST /api/v1/products should return 401 if unauthenticated', async () => {
      const res = await request(app).post('/api/v1/products').send({ name: 'Mouse', price: 50 });
      expect(res.status).toBe(401);
    });

    it('POST /api/v1/products should return 403 if customer role', async () => {
      const res = await request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ name: 'Mouse', price: 50 });

      expect(res.status).toBe(403);
    });

    it('POST /api/v1/products should create product when admin authenticated', async () => {
      mockProductRepo.existsBySlug.mockResolvedValue(false);
      mockProductRepo.existsBySku.mockResolvedValue(false);
      mockProductRepo.create.mockResolvedValue(mockProduct);

      const res = await request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Mechanical Gaming Keyboard',
          price: 129.99,
          stock: 25,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Mechanical Gaming Keyboard');
    });

    it('PATCH /api/v1/products/:id should update product when admin authenticated', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockProductRepo.update.mockResolvedValue({
        ...mockProduct,
        price: 119.99,
      });

      const res = await request(app)
        .patch(`/api/v1/products/${mockProduct.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ price: 119.99 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.price).toBe(119.99);
    });

    it('PATCH /api/v1/products/:id/stock should update product stock', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockProductRepo.updateStock.mockResolvedValue({
        ...mockProduct,
        stock: 50,
      });

      const res = await request(app)
        .patch(`/api/v1/products/${mockProduct.id}/stock`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ stock: 50 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.stock).toBe(50);
    });

    it('DELETE /api/v1/products/:id should delete product', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockProductRepo.delete.mockResolvedValue(true);

      const res = await request(app)
        .delete(`/api/v1/products/${mockProduct.id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });
});
