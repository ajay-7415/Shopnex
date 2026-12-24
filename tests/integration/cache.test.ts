import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { ICacheService } from '../../src/application/interfaces/ICacheService';
import { UserRole } from '../../src/domain/enums/UserRole';
import { env } from '../../src/config/env';

describe('Cache Endpoints (Integration Tests)', () => {
  let app: express.Application;
  let mockCacheService: jest.Mocked<ICacheService>;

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

  beforeAll(() => {
    mockCacheService = {
      get: jest.fn(),
      set: jest.fn().mockResolvedValue(true),
      getOrLoad: jest.fn(),
      del: jest.fn().mockResolvedValue(true),
      delPattern: jest.fn().mockResolvedValue(3),
      flush: jest.fn().mockResolvedValue(true),
      isHealthy: jest.fn().mockResolvedValue({
        status: 'healthy',
        type: 'memory',
        keysCount: 5,
      }),
    };

    container.registerInstance('ICacheService', mockCacheService);
    app = createApp();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/cache/flush', () => {
    it('should allow admin to flush entire cache (200)', async () => {
      const response = await request(app)
        .post('/api/v1/cache/flush')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.flushed).toBe(true);
      expect(mockCacheService.flush).toHaveBeenCalled();
    });

    it('should forbid customer from flushing cache (403)', async () => {
      const response = await request(app)
        .post('/api/v1/cache/flush')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(403);
    });

    it('should reject unauthenticated flush request (401)', async () => {
      const response = await request(app).post('/api/v1/cache/flush');
      expect(response.status).toBe(401);
    });
  });

  describe('GET /api/v1/cache/health', () => {
    it('should allow admin to inspect cache health (200)', async () => {
      const response = await request(app)
        .get('/api/v1/cache/health')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.status).toBe('healthy');
      expect(mockCacheService.isHealthy).toHaveBeenCalled();
    });
  });
});
