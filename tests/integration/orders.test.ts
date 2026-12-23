import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { IOrderRepository } from '../../src/application/interfaces/IOrderRepository';
import { IProductRepository } from '../../src/application/interfaces/IProductRepository';
import { ICartRepository } from '../../src/application/interfaces/ICartRepository';
import { ICouponRepository } from '../../src/application/interfaces/ICouponRepository';
import { UserRole } from '../../src/domain/enums/UserRole';
import { OrderStatus } from '../../src/domain/enums/OrderStatus';
import { PaymentStatus } from '../../src/domain/enums/PaymentStatus';
import { ProductStatus } from '../../src/domain/enums/ProductStatus';
import { IOrder } from '../../src/domain/entities/Order';
import { IProduct } from '../../src/domain/entities/Product';
import { env } from '../../src/config/env';

describe('Order Endpoints (Integration Tests)', () => {
  let app: express.Application;
  let mockOrderRepo: jest.Mocked<IOrderRepository>;
  let mockProductRepo: jest.Mocked<IProductRepository>;
  let mockCartRepo: jest.Mocked<ICartRepository>;
  let mockCouponRepo: jest.Mocked<ICouponRepository>;

  const customerId = '507f1f77bcf86cd799439011';
  const otherCustomerId = '507f1f77bcf86cd799439012';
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

  const mockProduct: IProduct = {
    id: '507f1f77bcf86cd799439001',
    name: 'Wireless Headphones',
    slug: 'wireless-headphones',
    sku: 'SKU-001',
    price: 100,
    stock: 20,
    lowStockThreshold: 5,
    status: ProductStatus.PUBLISHED,
    tags: [],
    images: ['https://example.com/headphones.jpg'],
    variants: [],
    averageRating: 5,
    reviewCount: 1,
    isFeatured: false,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockShippingAddress = {
    fullName: 'John Doe',
    phone: '+1234567890',
    addressLine1: '123 Market St',
    city: 'San Francisco',
    state: 'CA',
    postalCode: '94105',
    country: 'USA',
  };

  const mockOrder: IOrder = {
    id: '507f1f77bcf86cd799439055',
    orderNumber: 'ORD-987654',
    userId: customerId,
    items: [
      {
        productId: mockProduct.id,
        name: mockProduct.name,
        sku: mockProduct.sku,
        price: 100,
        quantity: 2,
        itemTotal: 200,
      },
    ],
    shippingAddress: mockShippingAddress,
    paymentMethod: 'stripe',
    paymentStatus: PaymentStatus.PENDING,
    orderStatus: OrderStatus.PENDING,
    subtotal: 200,
    discount: 0,
    shippingFee: 0,
    tax: 16,
    totalAmount: 216,
    statusHistory: [
      {
        status: OrderStatus.PENDING,
        comment: 'Order placed successfully',
        changedAt: new Date(),
      },
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeAll(() => {
    mockOrderRepo = {
      create: jest.fn().mockImplementation((data) => Promise.resolve({ ...mockOrder, ...data })),
      findById: jest.fn(),
      findByOrderNumber: jest.fn(),
      findByUserId: jest.fn(),
      findAll: jest.fn(),
      update: jest
        .fn()
        .mockImplementation((id, data) => Promise.resolve({ ...mockOrder, ...data })),
      countByUserId: jest.fn().mockResolvedValue(1),
      countCouponRedemptions: jest.fn().mockResolvedValue(0),
      hasDeliveredProduct: jest.fn().mockResolvedValue(false),
      countAll: jest.fn().mockResolvedValue(1),
      findUnpaidOnlineIds: jest.fn(),
    };

    mockProductRepo = {
      create: jest.fn(),
      findById: jest.fn().mockResolvedValue({ ...mockProduct }),
      findBySlug: jest.fn(),
      findBySku: jest.fn(),
      findAll: jest.fn(),
      findLowStock: jest.fn(),
      findFeatured: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      updateStock: jest.fn().mockResolvedValue({ ...mockProduct, stock: 18 }),
      existsBySlug: jest.fn(),
      existsBySku: jest.fn(),
    };

    mockCartRepo = {
      findByUserId: jest.fn().mockResolvedValue({
        id: 'cart-1',
        userId: customerId,
        items: [
          {
            productId: mockProduct.id,
            name: mockProduct.name,
            sku: mockProduct.sku,
            price: 100,
            quantity: 2,
            itemTotal: 200,
          },
        ],
        itemCount: 1,
        totalQuantity: 2,
        subtotal: 200,
        discount: 0,
        total: 200,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      save: jest.fn(),
      clear: jest.fn().mockResolvedValue(true),
      delete: jest.fn(),
    };

    mockCouponRepo = {
      findById: jest.fn(),
      findByCode: jest.fn(),
      findAll: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      incrementUsedCount: jest.fn(),
      decrementUsedCount: jest.fn(),
    };

    container.registerInstance('IOrderRepository', mockOrderRepo);
    container.registerInstance('IPaymentRepository', { findByOrderId: async () => null });
    container.registerInstance('IProductRepository', mockProductRepo);
    container.registerInstance('ITransactionRunner', {
      run: <T>(operation: () => Promise<T>) => operation(),
    });
    container.registerInstance('ICartRepository', mockCartRepo);
    container.registerInstance('ICouponRepository', mockCouponRepo);

    app = createApp();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/orders', () => {
    it('should return 401 when unauthorized', async () => {
      const res = await request(app).post('/api/v1/orders').send({});
      expect(res.status).toBe(401);
    });

    it('should return 400 when payload is invalid (missing address fields)', async () => {
      const res = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          shippingAddress: { fullName: 'J' }, // too short
        });
      expect(res.status).toBe(400);
    });

    it('should place order successfully and return 201', async () => {
      mockCartRepo.findByUserId.mockResolvedValue({
        id: 'cart-1',
        userId: customerId,
        items: [
          {
            productId: mockProduct.id,
            name: mockProduct.name,
            sku: mockProduct.sku,
            price: 100,
            quantity: 2,
            itemTotal: 200,
          },
        ],
        itemCount: 1,
        totalQuantity: 2,
        subtotal: 200,
        discount: 0,
        total: 200,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          shippingAddress: mockShippingAddress,
          paymentMethod: 'stripe',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.orderNumber).toBeDefined();
    });
  });

  describe('GET /api/v1/orders', () => {
    it('should return 401 if unauthenticated', async () => {
      const res = await request(app).get('/api/v1/orders');
      expect(res.status).toBe(401);
    });

    it('should return user orders list when authenticated', async () => {
      mockOrderRepo.findByUserId.mockResolvedValue({
        orders: [mockOrder],
        total: 1,
      });

      const res = await request(app)
        .get('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.orders).toHaveLength(1);
    });
  });

  describe('GET /api/v1/orders/:id', () => {
    it('should return order details for order owner', async () => {
      mockOrderRepo.findById.mockResolvedValue(mockOrder);

      const res = await request(app)
        .get(`/api/v1/orders/${mockOrder.id}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(mockOrder.id);
    });

    it('should return 403 when customer accesses another customer order', async () => {
      mockOrderRepo.findById.mockResolvedValue({
        ...mockOrder,
        userId: otherCustomerId,
      });

      const res = await request(app)
        .get(`/api/v1/orders/${mockOrder.id}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(403);
    });

    it('should return 404 if order does not exist', async () => {
      mockOrderRepo.findById.mockResolvedValue(null);

      const res = await request(app)
        .get('/api/v1/orders/507f1f77bcf86cd799439099')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(404);
    });
  });

  describe('PATCH /api/v1/orders/:id/cancel', () => {
    it('should cancel pending order successfully', async () => {
      mockOrderRepo.findById.mockResolvedValue({
        ...mockOrder,
        orderStatus: OrderStatus.PENDING,
      });

      const res = await request(app)
        .patch(`/api/v1/orders/${mockOrder.id}/cancel`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ reason: 'Found a cheaper option' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.orderStatus).toBe(OrderStatus.CANCELLED);
    });
  });

  describe('Admin Routes', () => {
    it('should return 403 when customer accesses admin endpoint', async () => {
      const res = await request(app)
        .get('/api/v1/orders/admin/all')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(403);
    });

    it('should return all orders for admin', async () => {
      mockOrderRepo.findAll.mockResolvedValue({
        orders: [mockOrder],
        total: 1,
      });

      const res = await request(app)
        .get('/api/v1/orders/admin/all')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.orders).toHaveLength(1);
    });

    it('should allow admin to update order status to SHIPPED', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...mockOrder, paymentStatus: PaymentStatus.PAID });

      const res = await request(app)
        .patch(`/api/v1/orders/${mockOrder.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          status: OrderStatus.SHIPPED,
          trackingNumber: 'TRACK-123456',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.orderStatus).toBe(OrderStatus.SHIPPED);
    });
  });
});
