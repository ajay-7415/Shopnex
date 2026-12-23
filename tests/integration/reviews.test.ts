import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { IReviewRepository } from '../../src/application/interfaces/IReviewRepository';
import { IProductRepository } from '../../src/application/interfaces/IProductRepository';
import { UserRole } from '../../src/domain/enums/UserRole';
import { ReviewStatus } from '../../src/domain/enums/ReviewStatus';
import { ProductStatus } from '../../src/domain/enums/ProductStatus';
import { IReview } from '../../src/domain/entities/Review';
import { IProduct } from '../../src/domain/entities/Product';
import { env } from '../../src/config/env';

describe('Review Endpoints (Integration Tests)', () => {
  let app: express.Application;
  let mockReviewRepo: jest.Mocked<IReviewRepository>;
  let mockProductRepo: jest.Mocked<IProductRepository>;

  const customerId = '507f1f77bcf86cd799439011';
  const otherCustomerId = '507f1f77bcf86cd799439012';
  const adminId = '507f1f77bcf86cd799439099';
  const productId = '507f1f77bcf86cd799439033';
  const reviewId = '507f1f77bcf86cd799439044';

  const customerToken = jwt.sign(
    { id: customerId, email: 'customer@example.com', role: UserRole.CUSTOMER },
    env.JWT_SECRET,
    { expiresIn: '15m' },
  );

  const otherCustomerToken = jwt.sign(
    { id: otherCustomerId, email: 'other@example.com', role: UserRole.CUSTOMER },
    env.JWT_SECRET,
    { expiresIn: '15m' },
  );

  const adminToken = jwt.sign(
    { id: adminId, email: 'admin@example.com', role: UserRole.ADMIN },
    env.JWT_SECRET,
    { expiresIn: '15m' },
  );

  const mockProduct: IProduct = {
    id: productId,
    name: 'Wireless Earbuds',
    slug: 'wireless-earbuds',
    sku: 'SKU-EARBUDS',
    price: 99,
    stock: 100,
    lowStockThreshold: 10,
    status: ProductStatus.PUBLISHED,
    tags: ['audio'],
    images: ['https://example.com/earbuds.jpg'],
    variants: [],
    averageRating: 5.0,
    reviewCount: 1,
    isFeatured: false,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockReview: IReview = {
    id: reviewId,
    productId,
    userId: customerId,
    userName: 'Customer',
    rating: 5,
    title: 'Fantastic sound',
    comment: 'Super clear highs and deep bass.',
    status: ReviewStatus.APPROVED,
    isVerifiedPurchase: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeAll(() => {
    mockReviewRepo = {
      create: jest.fn().mockImplementation((data) => Promise.resolve({ ...mockReview, ...data })),
      findById: jest.fn(),
      findByProductAndUser: jest.fn(),
      findByProductId: jest.fn().mockResolvedValue({
        reviews: [mockReview],
        total: 1,
      }),
      findAll: jest.fn().mockResolvedValue({
        reviews: [mockReview],
        total: 1,
      }),
      update: jest
        .fn()
        .mockImplementation((id, data) => Promise.resolve({ ...mockReview, ...data })),
      delete: jest.fn().mockResolvedValue(true),
      calculateProductRatingStats: jest.fn().mockResolvedValue({
        averageRating: 5.0,
        reviewCount: 1,
      }),
    };

    mockProductRepo = {
      create: jest.fn(),
      findById: jest.fn().mockResolvedValue(mockProduct),
      findBySlug: jest.fn(),
      findBySku: jest.fn(),
      findAll: jest.fn(),
      findLowStock: jest.fn(),
      findFeatured: jest.fn(),
      update: jest
        .fn()
        .mockImplementation((id, data) => Promise.resolve({ ...mockProduct, ...data })),
      delete: jest.fn(),
      updateStock: jest.fn(),
      existsBySlug: jest.fn(),
      existsBySku: jest.fn(),
    };

    container.registerInstance('IReviewRepository', mockReviewRepo);
    container.registerInstance('IProductRepository', mockProductRepo);
    container.registerInstance('IOrderRepository', {
      hasDeliveredProduct: jest.fn().mockResolvedValue(true),
    });

    app = createApp();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/reviews/products/:productId', () => {
    it('should allow customer to create a review (201)', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockReviewRepo.findByProductAndUser.mockResolvedValue(null);

      const response = await request(app)
        .post(`/api/v1/reviews/products/${productId}`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          rating: 5,
          title: 'Fantastic sound',
          comment: 'Super clear highs and deep bass.',
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.title).toBe('Fantastic sound');
      expect(mockReviewRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ userName: 'Casey' }),
      );
    });

    it('should reject unauthenticated review submission (401)', async () => {
      const response = await request(app).post(`/api/v1/reviews/products/${productId}`).send({
        rating: 5,
        title: 'Fantastic sound',
        comment: 'Super clear highs and deep bass.',
      });

      expect(response.status).toBe(401);
    });

    it('should reject invalid review rating (400)', async () => {
      const response = await request(app)
        .post(`/api/v1/reviews/products/${productId}`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          rating: 7, // Invalid rating > 5
          title: 'Fantastic sound',
          comment: 'Super clear highs and deep bass.',
        });

      expect(response.status).toBe(400);
    });
  });

  describe('GET /api/v1/reviews/products/:productId', () => {
    it('should return product reviews publicly (200)', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockReviewRepo.findByProductId.mockResolvedValue({
        reviews: [mockReview],
        total: 1,
      });

      const response = await request(app).get(`/api/v1/reviews/products/${productId}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.reviews).toHaveLength(1);
    });

    it('caps the page size anonymous callers can request', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockReviewRepo.findByProductId.mockResolvedValue({ reviews: [], total: 0 });

      await request(app).get(`/api/v1/reviews/products/${productId}?limit=1000000`);

      expect(mockReviewRepo.findByProductId).toHaveBeenCalledWith(productId, 1, 100);
    });
  });

  describe('GET /api/v1/reviews/admin', () => {
    it('should allow admin to list all reviews (200)', async () => {
      const response = await request(app)
        .get('/api/v1/reviews/admin')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.reviews).toHaveLength(1);
    });

    it('falls back to defaults for malformed page numbers', async () => {
      mockReviewRepo.findAll.mockResolvedValue({ reviews: [], total: 0 });

      await request(app)
        .get('/api/v1/reviews/admin?page=abc&limit=-3')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(mockReviewRepo.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ page: 1, limit: 1 }),
      );
    });

    it('should forbid customer from accessing admin reviews (403)', async () => {
      const response = await request(app)
        .get('/api/v1/reviews/admin')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(403);
    });
  });

  describe('PATCH /api/v1/reviews/:id/status', () => {
    it('should allow admin to moderate review status (200)', async () => {
      mockReviewRepo.findById.mockResolvedValue(mockReview);

      const response = await request(app)
        .patch(`/api/v1/reviews/${reviewId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: ReviewStatus.REJECTED });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    it('should forbid non-admin from moderating status (403)', async () => {
      const response = await request(app)
        .patch(`/api/v1/reviews/${reviewId}/status`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ status: ReviewStatus.REJECTED });

      expect(response.status).toBe(403);
    });
  });

  describe('DELETE /api/v1/reviews/:id', () => {
    it('should allow review owner to delete review (200)', async () => {
      mockReviewRepo.findById.mockResolvedValue(mockReview);

      const response = await request(app)
        .delete(`/api/v1/reviews/${reviewId}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    it('should forbid another customer from deleting review (403)', async () => {
      mockReviewRepo.findById.mockResolvedValue(mockReview);

      const response = await request(app)
        .delete(`/api/v1/reviews/${reviewId}`)
        .set('Authorization', `Bearer ${otherCustomerToken}`);

      expect(response.status).toBe(403);
    });
  });
});
