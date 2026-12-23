import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { ICategoryRepository } from '../../src/application/interfaces/ICategoryRepository';
import { UserRole } from '../../src/domain/enums/UserRole';
import { ICategory } from '../../src/domain/entities/Category';
import { env } from '../../src/config/env';

describe('Category Endpoints (Integration Tests)', () => {
  let app: express.Application;
  let mockCategoryRepo: jest.Mocked<ICategoryRepository>;

  const mockRootCategory: ICategory = {
    id: '507f1f77bcf86cd799439001',
    name: 'Electronics',
    slug: 'electronics',
    description: 'Electronic gadgets',
    parentId: null,
    level: 0,
    isActive: true,
    displayOrder: 1,
    productCount: 10,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockChildCategory: ICategory = {
    id: '507f1f77bcf86cd799439002',
    name: 'Smartphones',
    slug: 'smartphones',
    description: 'Mobile phones',
    parentId: '507f1f77bcf86cd799439001',
    level: 1,
    isActive: true,
    displayOrder: 1,
    productCount: 4,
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
      countProducts: jest.fn().mockResolvedValue(new Map()),
      updateChildrenParent: jest.fn(),
      updateChildrenLevel: jest.fn(),
    };

    container.registerInstance('ICategoryRepository', mockCategoryRepo);
    app = createApp();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Public Endpoints', () => {
    describe('GET /api/v1/categories', () => {
      it('should return paginated list of categories without authentication', async () => {
        mockCategoryRepo.findAll.mockResolvedValue({
          categories: [mockRootCategory, mockChildCategory],
          total: 2,
        });

        const res = await request(app).get('/api/v1/categories?page=1&limit=10');

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data).toHaveLength(2);
        expect(res.body.meta).toBeDefined();
        expect(res.body.meta.total).toBe(2);
      });
    });

    describe('GET /api/v1/categories/tree', () => {
      it('should return nested hierarchical category tree', async () => {
        mockCategoryRepo.findAllRaw.mockResolvedValue([mockRootCategory, mockChildCategory]);

        const res = await request(app).get('/api/v1/categories/tree');

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0].id).toBe('507f1f77bcf86cd799439001');
        expect(res.body.data[0].children).toHaveLength(1);
        expect(res.body.data[0].children[0].id).toBe('507f1f77bcf86cd799439002');
      });
    });

    describe('GET /api/v1/categories/:id', () => {
      it('should return category by ID', async () => {
        mockCategoryRepo.findById.mockResolvedValue(mockRootCategory);

        const res = await request(app).get(`/api/v1/categories/${mockRootCategory.id}`);

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.name).toBe('Electronics');
      });

      it('should return 404 when category ID is not found', async () => {
        mockCategoryRepo.findById.mockResolvedValue(null);

        const res = await request(app).get('/api/v1/categories/507f1f77bcf86cd799439099');

        expect(res.status).toBe(404);
        expect(res.body.success).toBe(false);
      });
    });

    describe('GET /api/v1/categories/slug/:slug', () => {
      it('should return category by slug', async () => {
        mockCategoryRepo.findBySlug.mockResolvedValue(mockRootCategory);

        const res = await request(app).get('/api/v1/categories/slug/electronics');

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.slug).toBe('electronics');
      });

      it('should return 404 if slug is not found', async () => {
        mockCategoryRepo.findBySlug.mockResolvedValue(null);

        const res = await request(app).get('/api/v1/categories/slug/non-existent');

        expect(res.status).toBe(404);
        expect(res.body.success).toBe(false);
      });
    });
  });

  describe('Admin Endpoints', () => {
    describe('POST /api/v1/categories', () => {
      it('should return 401 Unauthorized when no token is provided', async () => {
        const res = await request(app).post('/api/v1/categories').send({ name: 'Laptops' });
        expect(res.status).toBe(401);
      });

      it('should return 403 Forbidden when accessed by customer role', async () => {
        const res = await request(app)
          .post('/api/v1/categories')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({ name: 'Laptops' });

        expect(res.status).toBe(403);
      });

      it('should return 400 Bad Request when name is missing', async () => {
        const res = await request(app)
          .post('/api/v1/categories')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({});

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
      });

      it('should create category successfully when admin token is provided', async () => {
        mockCategoryRepo.existsBySlug.mockResolvedValue(false);
        mockCategoryRepo.create.mockResolvedValue(mockRootCategory);

        const res = await request(app)
          .post('/api/v1/categories')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            name: 'Electronics',
            description: 'Electronic gadgets',
          });

        expect(res.status).toBe(201);
        expect(res.body.success).toBe(true);
        expect(res.body.data.name).toBe('Electronics');
      });
    });

    describe('PATCH /api/v1/categories/:id', () => {
      it('should return 403 when customer tries to update category', async () => {
        const res = await request(app)
          .patch(`/api/v1/categories/${mockRootCategory.id}`)
          .set('Authorization', `Bearer ${customerToken}`)
          .send({ name: 'Updated' });

        expect(res.status).toBe(403);
      });

      it('should update category when admin token is provided', async () => {
        mockCategoryRepo.findById.mockResolvedValue(mockRootCategory);
        mockCategoryRepo.update.mockResolvedValue({
          ...mockRootCategory,
          name: 'Updated Electronics',
        });

        const res = await request(app)
          .patch(`/api/v1/categories/${mockRootCategory.id}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ name: 'Updated Electronics' });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.name).toBe('Updated Electronics');
      });
    });

    describe('DELETE /api/v1/categories/:id', () => {
      it('should return 403 when customer tries to delete category', async () => {
        const res = await request(app)
          .delete(`/api/v1/categories/${mockRootCategory.id}`)
          .set('Authorization', `Bearer ${customerToken}`);

        expect(res.status).toBe(403);
      });

      it('should delete category when admin token is provided', async () => {
        mockCategoryRepo.findById.mockResolvedValue(mockRootCategory);
        mockCategoryRepo.delete.mockResolvedValue(true);

        const res = await request(app)
          .delete(`/api/v1/categories/${mockRootCategory.id}`)
          .set('Authorization', `Bearer ${adminToken}`);

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
      });
    });
  });
});
