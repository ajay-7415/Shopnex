import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { IPaymentRepository } from '../../src/application/interfaces/IPaymentRepository';
import { IOrderRepository } from '../../src/application/interfaces/IOrderRepository';
import { StripeProvider } from '../../src/infrastructure/payment/StripeProvider';
import { UserRole } from '../../src/domain/enums/UserRole';
import { OrderStatus } from '../../src/domain/enums/OrderStatus';
import { PaymentStatus } from '../../src/domain/enums/PaymentStatus';
import { IOrder } from '../../src/domain/entities/Order';
import { IPayment } from '../../src/domain/entities/Payment';
import { env } from '../../src/config/env';

describe('Payment Endpoints (Integration Tests)', () => {
  let app: express.Application;
  let mockPaymentRepo: jest.Mocked<IPaymentRepository>;
  let mockOrderRepo: jest.Mocked<IOrderRepository>;
  let mockStripeProvider: jest.Mocked<StripeProvider>;

  const customerId = '507f1f77bcf86cd799439011';
  const adminId = '507f1f77bcf86cd799439099';
  const orderId = '507f1f77bcf86cd799439055';
  const paymentId = '507f1f77bcf86cd799439066';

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

  const mockOrder: IOrder = {
    id: orderId,
    orderNumber: 'ORD-123456',
    userId: customerId,
    items: [
      {
        productId: 'prod-1',
        name: 'Headphones',
        sku: 'SKU-01',
        price: 100,
        quantity: 1,
        itemTotal: 100,
      },
    ],
    shippingAddress: {
      fullName: 'Jane Doe',
      phone: '+1234567890',
      addressLine1: '123 Market St',
      city: 'San Francisco',
      state: 'CA',
      postalCode: '94105',
      country: 'USA',
    },
    paymentMethod: 'stripe',
    paymentStatus: PaymentStatus.PENDING,
    orderStatus: OrderStatus.PENDING,
    subtotal: 100,
    discount: 0,
    shippingFee: 0,
    tax: 10,
    totalAmount: 110,
    statusHistory: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPayment: IPayment = {
    id: paymentId,
    orderId,
    userId: customerId,
    amount: 110,
    currency: 'usd',
    paymentMethod: 'stripe',
    status: PaymentStatus.PENDING,
    stripeSessionId: 'cs_test_session_123',
    stripePaymentIntentId: 'pi_test_intent_123',
    transactionId: null,
    refundId: null,
    refundAmount: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeAll(() => {
    mockPaymentRepo = {
      create: jest.fn().mockImplementation((data) => Promise.resolve({ ...mockPayment, ...data })),
      findById: jest.fn(),
      findByOrderId: jest.fn(),
      findByStripeSessionId: jest.fn(),
      findByPaymentIntentId: jest.fn(),
      findByTransactionId: jest.fn(),
      update: jest
        .fn()
        .mockImplementation((id, data) => Promise.resolve({ ...mockPayment, ...data })),
      findUserPayments: jest.fn().mockResolvedValue({ payments: [mockPayment], total: 1 }),
    };

    mockOrderRepo = {
      create: jest.fn(),
      findById: jest.fn(),
      findByOrderNumber: jest.fn(),
      findByUserId: jest.fn(),
      findAll: jest.fn(),
      update: jest
        .fn()
        .mockImplementation((id, data) => Promise.resolve({ ...mockOrder, ...data })),
      countByUserId: jest.fn(),
      countCouponRedemptions: jest.fn().mockResolvedValue(0),
      hasDeliveredProduct: jest.fn().mockResolvedValue(false),
      countAll: jest.fn(),
      findUnpaidOnlineIds: jest.fn(),
    };

    mockStripeProvider = {
      createCheckoutSession: jest.fn().mockResolvedValue({
        sessionId: 'cs_test_session_123',
        url: 'https://checkout.stripe.com/pay/cs_test_session_123',
        paymentIntentId: 'pi_test_intent_123',
      }),
      constructWebhookEvent: jest.fn((payload: Buffer) => JSON.parse(payload.toString('utf8'))),
      createRefund: jest.fn().mockResolvedValue({
        refundId: 're_test_refund_123',
        amount: 50,
        status: 'succeeded',
      }),
      findRefund: jest.fn().mockResolvedValue(null),
    } as any;

    container.registerInstance('IPaymentRepository', mockPaymentRepo);
    container.registerInstance('IOrderRepository', mockOrderRepo);
    container.registerInstance(StripeProvider, mockStripeProvider);
    container.registerInstance('ITransactionRunner', {
      run: <T>(operation: () => Promise<T>) => operation(),
    });
    const receipts = new Set<string>();
    container.registerInstance('IWebhookReceiptStore', {
      processOnce: async (id: string, operation: () => Promise<void>) => {
        if (receipts.has(id)) return;
        await operation();
        receipts.add(id);
      },
    });

    app = createApp();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/payments/checkout-session', () => {
    it('should create a checkout session for valid order (201)', async () => {
      mockOrderRepo.findById.mockResolvedValue(mockOrder);
      mockPaymentRepo.findByOrderId.mockResolvedValue(null);

      const response = await request(app)
        .post('/api/v1/payments/checkout-session')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ orderId });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.sessionId).toBe('cs_test_session_123');
      expect(response.body.data.checkoutUrl).toContain('checkout.stripe.com');
    });

    describe('return links', () => {
      const { FRONTEND_URL, CORS_ORIGIN } = env;

      beforeEach(() => {
        env.FRONTEND_URL = 'https://shop.example.com';
        env.CORS_ORIGIN = '*, https://m.shop.example.com';
        mockOrderRepo.findById.mockResolvedValue(mockOrder);
        mockPaymentRepo.findByOrderId.mockResolvedValue(null);
      });

      afterEach(() => {
        Object.assign(env, { FRONTEND_URL, CORS_ORIGIN });
      });

      const checkout = (urls: { successUrl?: string; cancelUrl?: string }) =>
        request(app)
          .post('/api/v1/payments/checkout-session')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({ orderId, ...urls });

      it('may lead to the storefront and to other allowed web apps', async () => {
        const urls = {
          successUrl: 'https://shop.example.com/done?session_id={CHECKOUT_SESSION_ID}',
          cancelUrl: 'https://m.shop.example.com/cart',
        };
        await checkout(urls).expect(201);
        expect(mockStripeProvider.createCheckoutSession).toHaveBeenCalledWith(
          expect.objectContaining(urls),
        );
      });

      it.each([
        'https://evil.example/phish',
        'https://shop.example.com.evil.example/',
        'https://shop.example.com@evil.example/',
        'http://shop.example.com/',
        'javascript:alert(1)',
      ])('may not lead to %s', async (url) => {
        await checkout({ successUrl: url }).expect(400);
        await checkout({ cancelUrl: url }).expect(400);
        expect(mockStripeProvider.createCheckoutSession).not.toHaveBeenCalled();
      });
    });

    it('should reject without token (401)', async () => {
      const response = await request(app)
        .post('/api/v1/payments/checkout-session')
        .send({ orderId });

      expect(response.status).toBe(401);
    });

    it('should reject invalid payload (400)', async () => {
      const response = await request(app)
        .post('/api/v1/payments/checkout-session')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({});

      expect(response.status).toBe(400);
    });

    it('should return 404 when order is not found', async () => {
      mockOrderRepo.findById.mockResolvedValue(null);

      const response = await request(app)
        .post('/api/v1/payments/checkout-session')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ orderId: '507f1f77bcf86cd799439088' });

      expect(response.status).toBe(404);
    });
  });

  describe('POST /api/v1/payments/webhook', () => {
    it('should return 413 when the request body exceeds the webhook limit', async () => {
      const res = await request(app)
        .post('/api/v1/payments/webhook')
        .type('json')
        .send(JSON.stringify('x'.repeat(1024 * 1024)));

      expect(res.status).toBe(413);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toEqual([expect.objectContaining({ code: 'PAYLOAD_TOO_LARGE' })]);
    });

    it('should process checkout.session.completed event (200)', async () => {
      mockPaymentRepo.findByStripeSessionId.mockResolvedValue(mockPayment);

      const response = await request(app)
        .post('/api/v1/payments/webhook')
        .set('Stripe-Signature', 'test-signature')
        .send({
          id: 'evt_checkout_completed',
          type: 'checkout.session.completed',
          data: {
            object: {
              payment_status: 'paid',
              id: 'cs_test_session_123',
              payment_intent: 'pi_test_intent_123',
            },
          },
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.handled).toBe(true);
    });
  });

  it('rejects unsigned webhook requests', async () => {
    const response = await request(app).post('/api/v1/payments/webhook').send({});
    expect(response.status).toBe(400);
  });

  describe('POST /api/v1/payments/:id/refund', () => {
    it('should process refund for admin (200)', async () => {
      const paidPayment = {
        ...mockPayment,
        status: PaymentStatus.PAID,
      };
      mockPaymentRepo.findById.mockResolvedValue(paidPayment);

      const response = await request(app)
        .post(`/api/v1/payments/${paymentId}/refund`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'refund-smoke-test')
        .send({ amount: 50 });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(mockStripeProvider.createRefund).toHaveBeenCalledWith(
        'pi_test_intent_123',
        50,
        `refund:${paymentId}:refund-smoke-test`,
      );
      expect(mockPaymentRepo.update).toHaveBeenCalledWith(paymentId, {
        status: PaymentStatus.PAID,
        refundAmount: 50,
        refundId: 're_test_refund_123',
        refundReason: null,
      });
      expect(mockOrderRepo.update).not.toHaveBeenCalled();
    });

    it('should forbid customer from refunding (403)', async () => {
      const response = await request(app)
        .post(`/api/v1/payments/${paymentId}/refund`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ amount: 50 });

      expect(response.status).toBe(403);
    });
  });

  describe('GET /api/v1/payments/:id', () => {
    it('should return payment for owner (200)', async () => {
      mockPaymentRepo.findById.mockResolvedValue(mockPayment);

      const response = await request(app)
        .get(`/api/v1/payments/${paymentId}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(200);
      expect(response.body.data.id).toBe(paymentId);
    });

    it('should return 404 if payment does not exist', async () => {
      mockPaymentRepo.findById.mockResolvedValue(null);

      const response = await request(app)
        .get(`/api/v1/payments/${paymentId}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(404);
    });
  });

  describe('GET /api/v1/payments/order/:orderId', () => {
    it('should return payment by order ID (200)', async () => {
      mockPaymentRepo.findByOrderId.mockResolvedValue(mockPayment);

      const response = await request(app)
        .get(`/api/v1/payments/order/${orderId}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(200);
      expect(response.body.data.orderId).toBe(orderId);
    });
  });
});
