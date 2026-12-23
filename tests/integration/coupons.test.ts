import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { ICouponRepository } from '../../src/application/interfaces/ICouponRepository';
import { UserRole } from '../../src/domain/enums/UserRole';
import { ICoupon } from '../../src/domain/entities/Coupon';
import { env } from '../../src/config/env';

describe('Coupon Endpoints (Integration Tests)', () => {
  let app: express.Application;
  let mockCouponRepo: jest.Mocked<ICouponRepository>;

  const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);

  const mockCoupon: ICoupon = {
    id: '507f1f77bcf86cd799439001',
    code: 'WELCOME20',
    description: 'Welcome 20% discount',
    discountType: 'percentage',
    discountAmount: 20,
    minOrderAmount: 50,
    maxDiscountAmount: 40,
    startDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
    expiryDate: futureDate,
    usageLimit: 100,
    usedCount: 0,
    perUserLimit: 1,
    isActive: true,
    applicableCategories: [],
    applicableProducts: [],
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
    mockCouponRepo = {
      create: jest.fn(),
      findById: jest.fn(),
      findByCode: jest.fn(),
      findAll: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      incrementUsedCount: jest.fn(),
      decrementUsedCount: jest.fn(),
    };

    container.registerInstance('ICouponRepository', mockCouponRepo);
    container.registerInstance('IOrderRepository', {
      countCouponRedemptions: jest.fn().mockResolvedValue(0),
      hasDeliveredProduct: jest.fn().mockResolvedValue(false),
    });
    app = createApp();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/coupons/validate', () => {
    it('should validate and apply a valid coupon', async () => {
      mockCouponRepo.findByCode.mockResolvedValue(mockCoupon);

      const response = await request(app)
        .post('/api/v1/coupons/validate')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          code: 'WELCOME20',
          cartSubtotal: 100,
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.discount).toBe(20);
      expect(response.body.data.finalTotal).toBe(80);
    });

    it('should return 400 if minimum order amount is not met', async () => {
      mockCouponRepo.findByCode.mockResolvedValue(mockCoupon); // min is 50

      const response = await request(app)
        .post('/api/v1/coupons/validate')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          code: 'WELCOME20',
          cartSubtotal: 30,
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('should reject unauthenticated validation requests', async () => {
      const response = await request(app)
        .post('/api/v1/coupons/validate')
        .send({ code: 'WELCOME20', cartSubtotal: 100 });

      expect(response.status).toBe(401);
    });
  });

  describe('POST /api/v1/coupons (Admin)', () => {
    it('should allow admin to create a new coupon', async () => {
      mockCouponRepo.findByCode.mockResolvedValue(null);
      mockCouponRepo.create.mockResolvedValue(mockCoupon);

      const response = await request(app)
        .post('/api/v1/coupons')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          code: 'WELCOME20',
          discountType: 'percentage',
          discountAmount: 20,
          expiryDate: futureDate.toISOString(),
          minOrderAmount: 50,
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.code).toBe('WELCOME20');
    });

    it('should reject coupon creation by non-admin customer', async () => {
      const response = await request(app)
        .post('/api/v1/coupons')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          code: 'HACKED',
          discountType: 'percentage',
          discountAmount: 50,
          expiryDate: futureDate.toISOString(),
        });

      expect(response.status).toBe(403);
    });
  });

  describe('GET /api/v1/coupons (Admin)', () => {
    it('rejects a repeated search parameter instead of failing (400)', async () => {
      await request(app)
        .get('/api/v1/coupons?search=a&search=b')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(400);
    });

    it('should return paginated coupons for admin', async () => {
      mockCouponRepo.findAll.mockResolvedValue({
        coupons: [mockCoupon],
        total: 1,
      });

      const response = await request(app)
        .get('/api/v1/coupons')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveLength(1);
    });
  });

  describe('DELETE /api/v1/coupons/:id (Admin)', () => {
    it('should allow admin to delete a coupon', async () => {
      mockCouponRepo.findById.mockResolvedValue(mockCoupon);
      mockCouponRepo.delete.mockResolvedValue(true);

      const response = await request(app)
        .delete(`/api/v1/coupons/${mockCoupon.id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(204);
    });
  });
});
