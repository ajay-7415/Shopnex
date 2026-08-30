import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { IAnalyticsRepository } from '../../src/application/interfaces/IAnalyticsRepository';
import { UserRole } from '../../src/domain/enums/UserRole';
import { env } from '../../src/config/env';

describe('Analytics Endpoints (Integration Tests)', () => {
  let app: express.Application;
  let mockRepo: jest.Mocked<IAnalyticsRepository>;

  const customerId = '507f1f77bcf86cd799439011';
  const adminId = '507f1f77bcf86cd799439099';

  const customerToken = jwt.sign(
    { id: customerId, email: 'customer@example.com', role: UserRole.CUSTOMER },
    env.JWT_SECRET,
    { expiresIn: '15m' },
  );

  const adminToken = jwt.sign(
    { id: adminId, email: 'admin@example.com', role: UserRole.ADMIN },
    env.JWT_SECRET,
    { expiresIn: '15m' },
  );

  const mockOverview = {
    totalRevenue: 24500,
    totalOrders: 150,
    totalCustomers: 95,
    totalProducts: 50,
    averageOrderValue: 163.33,
  };

  const mockSales = [{ date: '2026-08-01', revenue: 1200, ordersCount: 8 }];

  const mockTopProducts = [
    {
      productId: '507f1f77bcf86cd799439022',
      name: 'Mechanical Keyboard',
      totalSold: 25,
      totalRevenue: 2500,
    },
  ];

  const mockOrderStatus = [{ status: 'DELIVERED', count: 120, percentage: 80 }];

  beforeAll(() => {
    mockRepo = {
      getOverviewMetrics: jest.fn().mockResolvedValue(mockOverview),
      getSalesTimeSeries: jest.fn().mockResolvedValue(mockSales),
      getTopSellingProducts: jest.fn().mockResolvedValue(mockTopProducts),
      getOrderStatusDistribution: jest.fn().mockResolvedValue(mockOrderStatus),
    };

    container.registerInstance('IAnalyticsRepository', mockRepo);
    app = createApp();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/v1/analytics/overview', () => {
    it('should return overview metrics for admin (200)', async () => {
      const response = await request(app)
        .get('/api/v1/analytics/overview')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.totalRevenue).toBe(24500);
      expect(mockRepo.getOverviewMetrics).toHaveBeenCalled();
    });

    it('should forbid customer from accessing analytics (403)', async () => {
      const response = await request(app)
        .get('/api/v1/analytics/overview')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(403);
    });

    it('should reject unauthenticated request (401)', async () => {
      const response = await request(app).get('/api/v1/analytics/overview');
      expect(response.status).toBe(401);
    });
  });

  describe('GET /api/v1/analytics/sales', () => {
    it('should return sales data for admin (200)', async () => {
      const response = await request(app)
        .get('/api/v1/analytics/sales?startDate=2026-08-01&endDate=2026-08-15')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(mockRepo.getSalesTimeSeries).toHaveBeenCalled();
    });
  });

  describe('GET /api/v1/analytics/top-products', () => {
    it('should return top selling products (200)', async () => {
      const response = await request(app)
        .get('/api/v1/analytics/top-products?limit=3')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(mockRepo.getTopSellingProducts).toHaveBeenCalledWith(3);
    });
  });

  describe('GET /api/v1/analytics/order-status', () => {
    it('should return order status distribution (200)', async () => {
      const response = await request(app)
        .get('/api/v1/analytics/order-status')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(mockRepo.getOrderStatusDistribution).toHaveBeenCalled();
    });
  });
});
