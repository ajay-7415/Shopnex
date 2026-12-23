import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { ITransactionRunner } from '../../src/application/interfaces/ITransactionRunner';
import { ICartRepository } from '../../src/application/interfaces/ICartRepository';
import { IProductRepository } from '../../src/application/interfaces/IProductRepository';
import { UserRole } from '../../src/domain/enums/UserRole';
import { ICart } from '../../src/domain/entities/Cart';
import { IProduct } from '../../src/domain/entities/Product';
import { ProductStatus } from '../../src/domain/enums/ProductStatus';
import { env } from '../../src/config/env';

describe('Cart Endpoints (Integration Tests)', () => {
  let app: express.Application;
  let mockCartRepo: jest.Mocked<ICartRepository>;
  let mockProductRepo: jest.Mocked<IProductRepository>;

  const userId = '507f1f77bcf86cd799439011';
  const customerToken = jwt.sign(
    { id: userId, email: 'customer@example.com', role: UserRole.CUSTOMER },
    env.JWT_SECRET,
    { expiresIn: '15m' },
  );

  const mockProduct: IProduct = {
    id: '507f1f77bcf86cd799439001',
    name: 'Wireless Headphones',
    slug: 'wireless-headphones',
    sku: 'SKU-HEAD-01',
    price: 100,
    stock: 20,
    lowStockThreshold: 5,
    status: ProductStatus.PUBLISHED,
    tags: [],
    images: ['https://example.com/item.jpg'],
    variants: [],
    averageRating: 4.5,
    reviewCount: 10,
    isFeatured: true,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockCart: ICart = {
    id: '507f1f77bcf86cd799439099',
    userId,
    items: [
      {
        productId: mockProduct.id,
        name: mockProduct.name,
        sku: mockProduct.sku,
        price: mockProduct.price,
        quantity: 2,
        itemTotal: 200,
      },
    ],
    itemCount: 1,
    totalQuantity: 2,
    subtotal: 200,
    discount: 0,
    total: 200,
    couponCode: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeAll(() => {
    mockCartRepo = {
      findByUserId: jest.fn(),
      save: jest.fn().mockImplementation((c) => Promise.resolve({ ...mockCart, ...c })),
      clear: jest.fn().mockResolvedValue(true),
      delete: jest.fn().mockResolvedValue(true),
    };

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

    container.registerInstance('ICartRepository', mockCartRepo);
    container.registerInstance('IProductRepository', mockProductRepo);
    container.registerInstance<ITransactionRunner>('ITransactionRunner', {
      run: (operation) => operation(),
    });
    app = createApp();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/v1/cart', () => {
    it('should return 401 if unauthenticated', async () => {
      const res = await request(app).get('/api/v1/cart');
      expect(res.status).toBe(401);
    });

    it('should return user cart when authenticated', async () => {
      mockCartRepo.findByUserId.mockResolvedValue(mockCart);

      const res = await request(app)
        .get('/api/v1/cart')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.userId).toBe(userId);
      expect(res.body.data.items).toHaveLength(1);
    });
  });

  describe('POST /api/v1/cart/items', () => {
    it('should add item to cart', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockCartRepo.findByUserId.mockResolvedValue(null);

      const res = await request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          productId: mockProduct.id,
          quantity: 2,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.subtotal).toBe(200);
    });

    it('should reject when quantity is invalid', async () => {
      const res = await request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          productId: mockProduct.id,
          quantity: 0,
        });

      expect(res.status).toBe(400);
    });
  });

  describe('PATCH /api/v1/cart/items/:productId', () => {
    it('should update item quantity in cart', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockCartRepo.findByUserId.mockResolvedValue(mockCart);

      const res = await request(app)
        .patch(`/api/v1/cart/items/${mockProduct.id}`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ quantity: 5 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalQuantity).toBe(5);
    });
  });

  describe('DELETE /api/v1/cart/items/:productId', () => {
    it('should remove item from cart', async () => {
      mockCartRepo.findByUserId.mockResolvedValue(mockCart);

      const res = await request(app)
        .delete(`/api/v1/cart/items/${mockProduct.id}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('DELETE /api/v1/cart', () => {
    it('should clear cart', async () => {
      const res = await request(app)
        .delete('/api/v1/cart')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items).toEqual([]);
    });
  });
});
