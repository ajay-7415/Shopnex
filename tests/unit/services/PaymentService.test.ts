import 'reflect-metadata';
import { PaymentService } from '../../../src/application/services/PaymentService';
import { IPaymentRepository } from '../../../src/application/interfaces/IPaymentRepository';
import { IOrderRepository } from '../../../src/application/interfaces/IOrderRepository';
import { StripeProvider } from '../../../src/infrastructure/payment/StripeProvider';
import { PaymentStatus } from '../../../src/domain/enums/PaymentStatus';
import { OrderStatus } from '../../../src/domain/enums/OrderStatus';
import { IPayment } from '../../../src/domain/entities/Payment';
import { IOrder } from '../../../src/domain/entities/Order';
import {
  NotFoundError,
  AuthorizationError,
  ValidationError,
  AppError,
} from '../../../src/shared/errors';

describe('PaymentService (Unit Tests)', () => {
  const orderPlaced = jest.fn();
  let paymentService: PaymentService;
  let mockPaymentRepo: jest.Mocked<IPaymentRepository>;
  let mockOrderRepo: jest.Mocked<IOrderRepository>;
  let mockStripeProvider: jest.Mocked<StripeProvider>;

  const userId = 'user-123';
  const otherUserId = 'user-456';
  const orderId = 'order-123';
  const paymentId = 'pay-123';

  const mockOrder: IOrder = {
    id: orderId,
    orderNumber: 'ORD-2026-0001',
    userId,
    items: [
      {
        productId: 'prod-1',
        name: 'Product 1',
        sku: 'SKU-1',
        price: 50,
        quantity: 2,
        itemTotal: 100,
      },
    ],
    shippingAddress: {
      fullName: 'John Doe',
      phone: '+1234567890',
      addressLine1: '123 Main St',
      city: 'New York',
      state: 'NY',
      postalCode: '10001',
      country: 'USA',
    },
    paymentMethod: 'stripe',
    paymentStatus: PaymentStatus.PENDING,
    orderStatus: OrderStatus.PENDING,
    subtotal: 100,
    discount: 0,
    shippingFee: 10,
    tax: 5,
    totalAmount: 115,
    statusHistory: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPayment: IPayment = {
    id: paymentId,
    orderId,
    userId,
    amount: 115,
    currency: 'usd',
    paymentMethod: 'stripe',
    status: PaymentStatus.PENDING,
    stripeSessionId: 'cs_test_123',
    stripePaymentIntentId: 'pi_test_123',
    transactionId: null,
    refundId: null,
    refundAmount: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    mockPaymentRepo = {
      create: jest.fn(),
      findById: jest.fn(),
      findByOrderId: jest.fn(),
      findByStripeSessionId: jest.fn(),
      findByPaymentIntentId: jest.fn(),
      findByTransactionId: jest.fn(),
      update: jest.fn(),
      findUserPayments: jest.fn(),
    };

    mockOrderRepo = {
      create: jest.fn(),
      findById: jest.fn(),
      findByOrderNumber: jest.fn(),
      findByUserId: jest.fn(),
      findAll: jest.fn(),
      update: jest.fn(),
      countByUserId: jest.fn(),
      countCouponRedemptions: jest.fn().mockResolvedValue(0),
      hasDeliveredProduct: jest.fn().mockResolvedValue(false),
      countAll: jest.fn(),
      findUnpaidOnlineIds: jest.fn(),
    };

    mockStripeProvider = {
      createCheckoutSession: jest.fn(),
      constructWebhookEvent: jest.fn(),
      createRefund: jest.fn(),
    } as any;

    paymentService = new PaymentService(
      mockPaymentRepo,
      mockOrderRepo,
      mockStripeProvider,
      { processOnce: async (_eventId, operation) => operation() },
      { run: (operation) => operation() },
      { orderPlaced },
    );
  });

  describe('createCheckoutSession', () => {
    it('should successfully create a checkout session and pending payment', async () => {
      mockOrderRepo.findById.mockResolvedValue(mockOrder);
      mockStripeProvider.createCheckoutSession.mockResolvedValue({
        sessionId: 'cs_test_123',
        url: 'https://checkout.stripe.com/pay/cs_test_123',
        paymentIntentId: 'pi_test_123',
      });
      mockPaymentRepo.findByOrderId.mockResolvedValue(null);
      mockPaymentRepo.create.mockResolvedValue(mockPayment);

      const result = await paymentService.createCheckoutSession(userId, 'user@example.com', {
        orderId,
      });

      expect(result.sessionId).toBe('cs_test_123');
      expect(result.checkoutUrl).toBe('https://checkout.stripe.com/pay/cs_test_123');
      expect(result.amount).toBe(115);
      expect(mockPaymentRepo.create).toHaveBeenCalled();
    });

    it('should update existing payment if one already exists for the order', async () => {
      mockOrderRepo.findById.mockResolvedValue(mockOrder);
      mockStripeProvider.createCheckoutSession.mockResolvedValue({
        sessionId: 'cs_test_new',
        url: 'https://checkout.stripe.com/pay/cs_test_new',
        paymentIntentId: 'pi_test_new',
      });
      mockPaymentRepo.findByOrderId.mockResolvedValue(mockPayment);
      mockPaymentRepo.update.mockResolvedValue({
        ...mockPayment,
        stripeSessionId: 'cs_test_new',
      });

      const result = await paymentService.createCheckoutSession(userId, 'user@example.com', {
        orderId,
      });

      expect(result.sessionId).toBe('cs_test_new');
      expect(mockPaymentRepo.update).toHaveBeenCalledWith(mockPayment.id, expect.any(Object));
    });

    it('should throw NotFoundError if order does not exist', async () => {
      mockOrderRepo.findById.mockResolvedValue(null);

      await expect(
        paymentService.createCheckoutSession(userId, 'user@example.com', { orderId: 'invalid' }),
      ).rejects.toThrow(NotFoundError);
    });

    it('should throw AuthorizationError if user does not own the order', async () => {
      mockOrderRepo.findById.mockResolvedValue(mockOrder);

      await expect(
        paymentService.createCheckoutSession(otherUserId, 'other@example.com', { orderId }),
      ).rejects.toThrow(AuthorizationError);
    });

    it('should throw AppError if order is already paid', async () => {
      mockOrderRepo.findById.mockResolvedValue({
        ...mockOrder,
        paymentStatus: PaymentStatus.PAID,
      });

      await expect(
        paymentService.createCheckoutSession(userId, 'user@example.com', { orderId }),
      ).rejects.toThrow(AppError);
    });

    it('should throw AppError if order is cancelled', async () => {
      mockOrderRepo.findById.mockResolvedValue({
        ...mockOrder,
        orderStatus: OrderStatus.CANCELLED,
      });

      await expect(
        paymentService.createCheckoutSession(userId, 'user@example.com', { orderId }),
      ).rejects.toThrow(AppError);
    });
  });

  describe('handleWebhook', () => {
    it('records a legacy charge for refund without marking a cancelled order paid', async () => {
      mockOrderRepo.findById.mockResolvedValue({
        ...mockOrder,
        orderStatus: OrderStatus.CANCELLED,
      });
      mockPaymentRepo.findByStripeSessionId.mockResolvedValue(mockPayment);
      await paymentService.handleWebhook({
        type: 'checkout.session.completed',
        data: { object: { id: 'cs_legacy', payment_status: 'paid', payment_intent: 'pi_legacy' } },
      });
      expect(mockPaymentRepo.update).toHaveBeenCalledWith(
        mockPayment.id,
        expect.objectContaining({ status: PaymentStatus.PAID }),
      );
      expect(mockOrderRepo.update).not.toHaveBeenCalled();
    });

    it('should handle checkout.session.completed and mark payment and order as PAID', async () => {
      const event = {
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_test_123',
            payment_status: 'paid',
            payment_intent: 'pi_test_123',
          },
        },
      };

      mockPaymentRepo.findByStripeSessionId.mockResolvedValue(mockPayment);
      mockOrderRepo.findById.mockResolvedValue(mockOrder);

      const result = await paymentService.handleWebhook(event);

      expect(result.handled).toBe(true);
      expect(mockPaymentRepo.update).toHaveBeenCalledWith(mockPayment.id, {
        status: PaymentStatus.PAID,
        transactionId: 'pi_test_123',
        stripePaymentIntentId: 'pi_test_123',
      });
      expect(mockOrderRepo.update).toHaveBeenCalledWith(mockPayment.orderId, {
        paymentStatus: PaymentStatus.PAID,
        orderStatus: OrderStatus.PROCESSING,
      });
    });

    it.each([
      ['no_payment_required', 1],
      ['unpaid', 0],
    ])('treats a completed session with status %s correctly', async (payment_status, updates) => {
      mockPaymentRepo.findByStripeSessionId.mockResolvedValue(mockPayment);
      mockOrderRepo.findById.mockResolvedValue(mockOrder);

      await paymentService.handleWebhook({
        type: 'checkout.session.completed',
        data: { object: { id: 'cs_test_123', payment_status, payment_intent: null } },
      });

      expect(mockOrderRepo.update).toHaveBeenCalledTimes(updates);
    });

    it('confirms an order once, although Stripe reports its payment twice', async () => {
      mockPaymentRepo.findByStripeSessionId.mockResolvedValue(mockPayment);
      mockPaymentRepo.findByPaymentIntentId.mockResolvedValue(mockPayment);
      const paid = { ...mockOrder, paymentStatus: PaymentStatus.PAID };
      mockOrderRepo.findById.mockResolvedValueOnce(mockOrder).mockResolvedValue(paid);
      mockOrderRepo.update.mockResolvedValue(paid);
      const deliver = (id: string, type: string, object: object) => {
        mockStripeProvider.constructWebhookEvent.mockReturnValue({
          id,
          type,
          data: { object },
        } as never);
        return paymentService.handleSignedWebhook(Buffer.from(''), 'signature');
      };

      await deliver('evt_1', 'checkout.session.completed', {
        id: 'cs_test_123',
        payment_status: 'paid',
        payment_intent: 'pi_test_123',
      });
      await deliver('evt_2', 'payment_intent.succeeded', { id: 'pi_test_123' });

      expect(orderPlaced).toHaveBeenCalledTimes(1);
      expect(orderPlaced).toHaveBeenCalledWith(mockPayment.orderId);
    });

    it('should handle payment_intent.succeeded', async () => {
      const event = {
        type: 'payment_intent.succeeded',
        data: {
          object: {
            id: 'pi_test_123',
          },
        },
      };

      mockPaymentRepo.findByPaymentIntentId.mockResolvedValue(mockPayment);

      const result = await paymentService.handleWebhook(event);

      expect(result.handled).toBe(true);
      expect(mockPaymentRepo.update).toHaveBeenCalledWith(mockPayment.id, {
        status: PaymentStatus.PAID,
        transactionId: 'pi_test_123',
      });
    });

    it('should handle payment_intent.payment_failed', async () => {
      const event = {
        type: 'payment_intent.payment_failed',
        data: {
          object: {
            id: 'pi_test_123',
          },
        },
      };

      mockPaymentRepo.findByPaymentIntentId.mockResolvedValue(mockPayment);

      const result = await paymentService.handleWebhook(event);

      expect(result.handled).toBe(true);
      expect(mockPaymentRepo.update).toHaveBeenCalledWith(mockPayment.id, {
        status: PaymentStatus.FAILED,
      });
      expect(mockOrderRepo.update).toHaveBeenCalledWith(mockPayment.orderId, {
        paymentStatus: PaymentStatus.FAILED,
      });
    });

    it('should handle charge.refunded', async () => {
      const event = {
        type: 'charge.refunded',
        data: {
          object: {
            payment_intent: 'pi_test_123',
            amount_refunded: 11500,
          },
        },
      };

      mockPaymentRepo.findByPaymentIntentId.mockResolvedValue({
        ...mockPayment,
        status: PaymentStatus.PAID,
      });

      mockPaymentRepo.update.mockResolvedValue({ ...mockPayment, status: PaymentStatus.REFUNDED });
      const result = await paymentService.handleWebhook(event);

      expect(result.handled).toBe(true);
      expect(mockPaymentRepo.update).toHaveBeenCalledWith(mockPayment.id, {
        status: PaymentStatus.REFUNDED,
        refundAmount: 115,
      });
    });
  });

  describe('processRefund', () => {
    it('should successfully issue refund for a paid payment', async () => {
      const paidPayment: IPayment = {
        ...mockPayment,
        status: PaymentStatus.PAID,
      };

      mockPaymentRepo.findById.mockResolvedValue(paidPayment);
      mockStripeProvider.createRefund.mockResolvedValue({
        refundId: 're_test_123',
        amount: 115,
        status: 'succeeded',
      });
      mockPaymentRepo.update.mockResolvedValue({
        ...paidPayment,
        status: PaymentStatus.REFUNDED,
        refundId: 're_test_123',
        refundAmount: 115,
      });

      const result = await paymentService.processRefund(paymentId, {});

      expect(result.status).toBe(PaymentStatus.REFUNDED);
      expect(mockStripeProvider.createRefund).toHaveBeenCalledWith('pi_test_123', 115);
      expect(mockOrderRepo.update).toHaveBeenCalledWith(orderId, {
        paymentStatus: PaymentStatus.REFUNDED,
        orderStatus: OrderStatus.REFUNDED,
      });
    });

    it('should throw NotFoundError if payment record does not exist', async () => {
      mockPaymentRepo.findById.mockResolvedValue(null);

      await expect(paymentService.processRefund('invalid-id', {})).rejects.toThrow(NotFoundError);
    });

    it('should throw AppError if payment is not in PAID status', async () => {
      mockPaymentRepo.findById.mockResolvedValue(mockPayment);

      await expect(paymentService.processRefund(paymentId, {})).rejects.toThrow(AppError);
    });

    it('should throw ValidationError if refund amount exceeds paid amount', async () => {
      mockPaymentRepo.findById.mockResolvedValue({
        ...mockPayment,
        status: PaymentStatus.PAID,
        amount: 100,
      });

      await expect(paymentService.processRefund(paymentId, { amount: 200 })).rejects.toThrow(
        ValidationError,
      );
    });
  });

  describe('getPaymentById & getPaymentByOrderId', () => {
    it('should return payment by ID for owner', async () => {
      mockPaymentRepo.findById.mockResolvedValue(mockPayment);

      const result = await paymentService.getPaymentById(paymentId, userId, 'customer');
      expect(result).toEqual(mockPayment);
    });

    it('should allow admin to view any payment by ID', async () => {
      mockPaymentRepo.findById.mockResolvedValue(mockPayment);

      const result = await paymentService.getPaymentById(paymentId, 'admin-user', 'admin');
      expect(result).toEqual(mockPayment);
    });

    it('should throw AuthorizationError when customer views another user payment', async () => {
      mockPaymentRepo.findById.mockResolvedValue(mockPayment);

      await expect(
        paymentService.getPaymentById(paymentId, otherUserId, 'customer'),
      ).rejects.toThrow(AuthorizationError);
    });

    it('should return payment by order ID for owner', async () => {
      mockPaymentRepo.findByOrderId.mockResolvedValue(mockPayment);

      const result = await paymentService.getPaymentByOrderId(orderId, userId, 'customer');
      expect(result).toEqual(mockPayment);
    });

    it('should throw NotFoundError if payment by order ID is not found', async () => {
      mockPaymentRepo.findByOrderId.mockResolvedValue(null);

      await expect(
        paymentService.getPaymentByOrderId('unknown-order', userId, 'customer'),
      ).rejects.toThrow(NotFoundError);
    });
  });
});
