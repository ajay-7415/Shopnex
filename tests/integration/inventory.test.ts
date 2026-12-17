import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { IProductRepository } from '../../src/application/interfaces/IProductRepository';
import { UserRole } from '../../src/domain/enums/UserRole';
import { env } from '../../src/config/env';

describe('Inventory Endpoints (Integration Tests)', () => {
  let app: express.Application;
  let mockProductRepo: jest.Mocked<IProductRepository>;

  const sampleProduct: any = {
    id: '507f1f77bcf86cd799439001',
    name: 'Logitech MX Master 3S',
    slug: 'logitech-mx-master-3s',
    sku: 'LOGI-MX-3S',
    stock: 12,
    lowStockThreshold: 5,
    price: 99.99,
    isActive: true,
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
      findFeatured: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      updateStock: jest.fn(),
      existsBySlug: jest.fn(),
      existsBySku: jest.fn(),
    };

    container.registerInstance('IProductRepository', mockProductRepo);
    app = createApp();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/v1/inventory', () => {
    it('should reject request without auth token with 401', async () => {
      const res = await request(app).get('/api/v1/inventory');
      expect(res.status).toBe(401);
    });

    it('should reject customer role with 403 Forbidden', async () => {
      const res = await request(app)
        .get('/api/v1/inventory')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(res.status).toBe(403);
    });

    it('should return 200 with inventory list and calculated statuses for admin', async () => {
      mockProductRepo.findAll.mockResolvedValue({
        products: [sampleProduct],
        total: 1,
      });

      const res = await request(app)
        .get('/api/v1/inventory')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].sku).toBe('LOGI-MX-3S');
      expect(res.body.data[0].stockStatus).toBe('in_stock');
    });
  });

  describe('GET /api/v1/inventory/low-stock', () => {
    it('should return low stock products when requested by admin', async () => {
      const lowStockProd = { ...sampleProduct, id: '507f1f77bcf86cd799439002', stock: 2 };
      mockProductRepo.findAll.mockResolvedValue({
        products: [lowStockProd],
        total: 1,
      });

      const res = await request(app)
        .get('/api/v1/inventory/low-stock')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].stockStatus).toBe('low_stock');
    });
  });

  describe('PATCH /api/v1/inventory/:id', () => {
    it('should return 400 when stock value is negative', async () => {
      const res = await request(app)
        .patch('/api/v1/inventory/507f1f77bcf86cd799439001')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ stock: -5 });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should return 200 and updated item when stock is valid', async () => {
      mockProductRepo.findById.mockResolvedValue(sampleProduct);
      mockProductRepo.updateStock.mockResolvedValue({ ...sampleProduct, stock: 45 });

      const res = await request(app)
        .patch('/api/v1/inventory/507f1f77bcf86cd799439001')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ stock: 45, lowStockThreshold: 10 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.stock).toBe(45);
    });
  });

  describe('POST /api/v1/inventory/bulk-update', () => {
    it('should return 400 when items array is empty', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/bulk-update')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ items: [] });

      expect(res.status).toBe(400);
    });

    it('should return 200 with update metrics for valid items', async () => {
      mockProductRepo.findBySku.mockResolvedValue(sampleProduct);
      mockProductRepo.updateStock.mockResolvedValue({ ...sampleProduct, stock: 100 });

      const res = await request(app)
        .post('/api/v1/inventory/bulk-update')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          items: [{ sku: 'LOGI-MX-3S', stock: 100 }],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.updatedCount).toBe(1);
    });
  });
});
