import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { IWishlistRepository } from '../../src/application/interfaces/IWishlistRepository';
import { IProductRepository } from '../../src/application/interfaces/IProductRepository';
import { CartService } from '../../src/application/services/CartService';
import { UserRole } from '../../src/domain/enums/UserRole';
import { ProductStatus } from '../../src/domain/enums/ProductStatus';
import { IProduct } from '../../src/domain/entities/Product';
import { env } from '../../src/config/env';

describe('Wishlist Endpoints (Integration Tests)', () => {
  let app: express.Application;
  let mockWishlistRepo: jest.Mocked<IWishlistRepository>;
  let mockProductRepo: jest.Mocked<IProductRepository>;
  let mockCartService: jest.Mocked<CartService>;

  const customerId = '507f1f77bcf86cd799439011';
  const productId = '507f1f77bcf86cd799439022';

  const customerToken = jwt.sign(
    { id: customerId, email: 'customer@example.com', role: UserRole.CUSTOMER },
    env.JWT_SECRET,
    { expiresIn: '15m' },
  );

  const mockProduct: IProduct = {
    id: productId,
    name: 'Smart Watch',
    slug: 'smart-watch',
    sku: 'SKU-WATCH',
    price: 250,
    stock: 15,
    lowStockThreshold: 2,
    status: ProductStatus.PUBLISHED,
    tags: ['electronics'],
    images: ['https://example.com/watch.jpg'],
    variants: [],
    averageRating: 4.7,
    reviewCount: 3,
    isFeatured: true,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPopulatedWishlist = {
    id: 'wish-507f1f77bcf86cd799439099',
    userId: customerId,
    items: [
      {
        product: mockProduct,
        addedAt: new Date(),
      },
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeAll(() => {
    mockWishlistRepo = {
      findByUserId: jest.fn(),
      findPopulatedByUserId: jest.fn().mockResolvedValue(mockPopulatedWishlist),
      addItem: jest.fn().mockResolvedValue({
        id: 'wish-507f1f77bcf86cd799439099',
        userId: customerId,
        items: [{ productId, addedAt: new Date() }],
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      removeItem: jest.fn().mockResolvedValue({
        id: 'wish-507f1f77bcf86cd799439099',
        userId: customerId,
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      clear: jest.fn().mockResolvedValue(true),
    };

    mockProductRepo = {
      create: jest.fn(),
      findById: jest.fn().mockResolvedValue(mockProduct),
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

    mockCartService = {
      addItem: jest.fn().mockResolvedValue({
        id: 'cart-123',
        userId: customerId,
        items: [],
        itemCount: 1,
        totalQuantity: 1,
        subtotal: 250,
        discount: 0,
        total: 250,
        createdAt: new Date(),
        updatedAt: new Date(),
      } as any),
    } as any;

    container.registerInstance('IWishlistRepository', mockWishlistRepo);
    container.registerInstance('IProductRepository', mockProductRepo);
    container.registerInstance(CartService, mockCartService);

    app = createApp();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/v1/wishlist', () => {
    it('should return authenticated user wishlist (200)', async () => {
      mockWishlistRepo.findPopulatedByUserId.mockResolvedValue(mockPopulatedWishlist);

      const response = await request(app)
        .get('/api/v1/wishlist')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.items).toHaveLength(1);
    });

    it('should reject unauthenticated request (401)', async () => {
      const response = await request(app).get('/api/v1/wishlist');
      expect(response.status).toBe(401);
    });
  });

  describe('POST /api/v1/wishlist/products/:productId', () => {
    it('should add product to wishlist (200)', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockWishlistRepo.findPopulatedByUserId.mockResolvedValue(mockPopulatedWishlist);

      const response = await request(app)
        .post(`/api/v1/wishlist/products/${productId}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.itemCount).toBe(1);
    });
  });

  describe('DELETE /api/v1/wishlist/products/:productId', () => {
    it('should remove product from wishlist (200)', async () => {
      mockWishlistRepo.findPopulatedByUserId.mockResolvedValue({
        ...mockPopulatedWishlist,
        items: [],
      });

      const response = await request(app)
        .delete(`/api/v1/wishlist/products/${productId}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.itemCount).toBe(0);
    });
  });

  describe('POST /api/v1/wishlist/products/:productId/move-to-cart', () => {
    it('passes on the chosen variant', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);

      await request(app)
        .post(`/api/v1/wishlist/products/${productId}/move-to-cart`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ variantId: 'var-1' })
        .expect(200);

      expect(mockCartService.addItem).toHaveBeenCalledWith(customerId, {
        productId,
        variantId: 'var-1',
        quantity: 1,
      });
    });

    it('should move item from wishlist to cart (200)', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockWishlistRepo.findPopulatedByUserId.mockResolvedValue({
        ...mockPopulatedWishlist,
        items: [],
      });

      const response = await request(app)
        .post(`/api/v1/wishlist/products/${productId}/move-to-cart`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.cart).toBeDefined();
      expect(response.body.data.wishlist).toBeDefined();
    });
  });

  describe('DELETE /api/v1/wishlist', () => {
    it('should clear entire wishlist (200)', async () => {
      mockWishlistRepo.clear.mockResolvedValue(true);

      const response = await request(app)
        .delete('/api/v1/wishlist')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });
  });
});
