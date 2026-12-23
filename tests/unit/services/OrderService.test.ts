import 'reflect-metadata';
import { OrderService } from '../../../src/application/services/OrderService';
import { OrderCancellationService } from '../../../src/application/services/OrderCancellationService';
import { IOrderRepository } from '../../../src/application/interfaces/IOrderRepository';
import { IProductRepository } from '../../../src/application/interfaces/IProductRepository';
import { ICartRepository } from '../../../src/application/interfaces/ICartRepository';
import { ICouponRepository } from '../../../src/application/interfaces/ICouponRepository';
import { NotFoundError, ValidationError, AuthorizationError } from '../../../src/shared/errors';
import { OrderStatus } from '../../../src/domain/enums/OrderStatus';
import { PaymentStatus } from '../../../src/domain/enums/PaymentStatus';
import { ProductStatus } from '../../../src/domain/enums/ProductStatus';
import { IProduct } from '../../../src/domain/entities/Product';
import { ICart } from '../../../src/domain/entities/Cart';
import { ICoupon } from '../../../src/domain/entities/Coupon';
import { IOrder } from '../../../src/domain/entities/Order';

describe('OrderService (Unit Tests)', () => {
  let orderService: OrderService;
  let mockNotifications: { orderPlaced: jest.Mock; orderStatusChanged: jest.Mock };
  let mockOrderRepo: jest.Mocked<IOrderRepository>;
  const findPaymentForOrder = jest.fn();
  const expireCheckoutSession = jest.fn();
  let mockProductRepo: jest.Mocked<IProductRepository>;
  let mockCartRepo: jest.Mocked<ICartRepository>;
  let mockCouponRepo: jest.Mocked<ICouponRepository>;

  const userId = 'user-123';

  const mockProduct: IProduct = {
    id: 'prod-1',
    name: 'Wireless Headphones',
    slug: 'wireless-headphones',
    sku: 'SKU-001',
    price: 100,
    stock: 10,
    lowStockThreshold: 2,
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
    addressLine1: '123 Main St',
    city: 'New York',
    state: 'NY',
    postalCode: '10001',
    country: 'USA',
  };

  const mockCart: ICart = {
    id: 'cart-1',
    userId,
    items: [
      {
        productId: 'prod-1',
        name: 'Wireless Headphones',
        sku: 'SKU-001',
        price: 100,
        quantity: 2,
        itemTotal: 200,
        image: 'https://example.com/headphones.jpg',
      },
    ],
    itemCount: 1,
    totalQuantity: 2,
    subtotal: 200,
    discount: 0,
    total: 200,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockOrder: IOrder = {
    id: 'order-1',
    orderNumber: 'ORD-12345',
    userId,
    items: [
      {
        productId: 'prod-1',
        name: 'Wireless Headphones',
        sku: 'SKU-001',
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

  beforeEach(() => {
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
      updateStock: jest.fn().mockResolvedValue({ ...mockProduct, stock: 8 }),
      existsBySlug: jest.fn(),
      existsBySku: jest.fn(),
    };

    mockCartRepo = {
      findByUserId: jest.fn().mockResolvedValue({ ...mockCart }),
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

    mockNotifications = {
      orderPlaced: jest.fn().mockResolvedValue(undefined),
      orderStatusChanged: jest.fn().mockResolvedValue(undefined),
    };
    orderService = new OrderService(
      mockOrderRepo,
      mockProductRepo,
      mockCartRepo,
      mockCouponRepo,
      { run: (operation) => operation() },
      new OrderCancellationService(
        mockOrderRepo,
        mockProductRepo,
        mockCouponRepo,
        { findByOrderId: findPaymentForOrder.mockResolvedValue(null) },
        { expireCheckoutSession: expireCheckoutSession.mockResolvedValue(undefined) },
        mockNotifications,
      ),
      mockNotifications,
    );
  });

  describe('createOrder', () => {
    it('queues an order confirmation email for the new order', async () => {
      const order = await orderService.createOrder(userId, {
        shippingAddress: mockShippingAddress,
        paymentMethod: 'cod',
        items: [{ productId: 'prod-1', quantity: 1 }],
      });

      expect(mockNotifications.orderPlaced).toHaveBeenCalledWith(order.id);
    });

    it('does not queue an email when the order fails', async () => {
      mockProductRepo.findById.mockResolvedValue(null);

      await expect(
        orderService.createOrder(userId, {
          shippingAddress: mockShippingAddress,
          paymentMethod: 'stripe',
          items: [{ productId: 'missing', quantity: 1 }],
        }),
      ).rejects.toThrow();
      expect(mockNotifications.orderPlaced).not.toHaveBeenCalled();
    });

    it('should create order from user cart, decrement stock, and clear cart', async () => {
      const order = await orderService.createOrder(userId, {
        shippingAddress: mockShippingAddress,
        paymentMethod: 'stripe',
      });

      expect(order.orderStatus).toBe(OrderStatus.PENDING);
      expect(mockProductRepo.updateStock).toHaveBeenCalledWith('prod-1', 8, undefined);
      expect(mockCartRepo.clear).toHaveBeenCalledWith(userId);
      expect(mockOrderRepo.create).toHaveBeenCalled();
    });

    it('should create order from direct items list', async () => {
      const order = await orderService.createOrder(userId, {
        shippingAddress: mockShippingAddress,
        paymentMethod: 'stripe',
        items: [{ productId: 'prod-1', quantity: 1 }],
      });

      expect(order).toBeDefined();
      expect(mockProductRepo.updateStock).toHaveBeenCalledWith('prod-1', 9, undefined);
      expect(mockCartRepo.clear).not.toHaveBeenCalled();
    });

    it('should throw ValidationError if cart is empty and no items provided', async () => {
      mockCartRepo.findByUserId.mockResolvedValue({ ...mockCart, items: [] });

      await expect(
        orderService.createOrder(userId, {
          shippingAddress: mockShippingAddress,
          paymentMethod: 'stripe',
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('should throw NotFoundError if product does not exist', async () => {
      mockProductRepo.findById.mockResolvedValue(null);

      await expect(
        orderService.createOrder(userId, {
          shippingAddress: mockShippingAddress,
          paymentMethod: 'stripe',
          items: [{ productId: 'unknown-prod', quantity: 1 }],
        }),
      ).rejects.toThrow(NotFoundError);
    });

    it.each([
      { status: ProductStatus.DRAFT },
      { status: ProductStatus.ARCHIVED },
      { isActive: false },
    ])('rejects unavailable products before reserving stock (%j)', async (availability) => {
      mockProductRepo.findById.mockResolvedValue({ ...mockProduct, ...availability });

      await expect(
        orderService.createOrder(userId, {
          shippingAddress: mockShippingAddress,
          paymentMethod: 'stripe',
          items: [{ productId: 'prod-1', quantity: 1 }],
        }),
      ).rejects.toThrow(NotFoundError);
      expect(mockProductRepo.updateStock).not.toHaveBeenCalled();
      expect(mockOrderRepo.create).not.toHaveBeenCalled();
    });

    it('rejects a product sold out by another checkout as a validation error', async () => {
      mockProductRepo.findById.mockResolvedValue({
        ...mockProduct,
        status: ProductStatus.OUT_OF_STOCK,
        stock: 0,
      });

      await expect(
        orderService.createOrder(userId, {
          shippingAddress: mockShippingAddress,
          paymentMethod: 'cod',
          items: [{ productId: mockProduct.id, quantity: 1 }],
        }),
      ).rejects.toThrow(ValidationError);
      expect(mockProductRepo.updateStock).not.toHaveBeenCalled();
      expect(mockOrderRepo.create).not.toHaveBeenCalled();
    });

    it('rejects a fractional quantity already stored in a cart', async () => {
      mockCartRepo.findByUserId.mockResolvedValue({
        ...mockCart,
        items: [{ ...mockCart.items[0], quantity: 0.5 }],
      });

      await expect(
        orderService.createOrder(userId, {
          shippingAddress: mockShippingAddress,
          paymentMethod: 'stripe',
        }),
      ).rejects.toThrow(ValidationError);
      expect(mockProductRepo.updateStock).not.toHaveBeenCalled();
    });

    it('should throw ValidationError if insufficient stock', async () => {
      mockProductRepo.findById.mockResolvedValue({ ...mockProduct, stock: 1 });

      await expect(
        orderService.createOrder(userId, {
          shippingAddress: mockShippingAddress,
          paymentMethod: 'stripe',
          items: [{ productId: 'prod-1', quantity: 5 }],
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('should apply valid coupon discount and increment used count', async () => {
      const mockCoupon: ICoupon = {
        id: 'coup-1',
        code: 'SAVE10',
        discountType: 'percentage',
        discountAmount: 10,
        minOrderAmount: 50,
        maxDiscountAmount: 50,
        startDate: new Date(Date.now() - 86400000),
        expiryDate: new Date(Date.now() + 86400000),
        usageLimit: 100,
        usedCount: 5,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockCouponRepo.findByCode.mockResolvedValue(mockCoupon);

      const order = await orderService.createOrder(userId, {
        shippingAddress: mockShippingAddress,
        paymentMethod: 'stripe',
        couponCode: 'SAVE10',
        items: [{ productId: 'prod-1', quantity: 1 }],
      });

      expect(order.discount).toBe(10);
      expect(mockCouponRepo.incrementUsedCount).toHaveBeenCalledWith('coup-1');
    });

    it('rejects a one-per-customer coupon the customer already redeemed', async () => {
      const oncePerCustomer: ICoupon = {
        id: 'coup-2',
        code: 'WELCOME',
        discountType: 'fixed',
        discountAmount: 10,
        minOrderAmount: 0,
        startDate: new Date(Date.now() - 86400000),
        expiryDate: new Date(Date.now() + 86400000),
        usageLimit: 100,
        usedCount: 1,
        perUserLimit: 1,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockCouponRepo.findByCode.mockResolvedValue(oncePerCustomer);
      mockOrderRepo.countCouponRedemptions.mockResolvedValue(1);

      await expect(
        orderService.createOrder(userId, {
          shippingAddress: mockShippingAddress,
          paymentMethod: 'stripe',
          couponCode: 'welcome',
          items: [{ productId: 'prod-1', quantity: 1 }],
        }),
      ).rejects.toThrow('You have already used this coupon');
      expect(mockOrderRepo.countCouponRedemptions).toHaveBeenCalledWith(userId, 'WELCOME');
      expect(mockCouponRepo.incrementUsedCount).not.toHaveBeenCalled();
    });

    it('stores the canonical coupon code on the order', async () => {
      mockCouponRepo.findByCode.mockResolvedValue({
        id: 'coup-3',
        code: 'SPRING',
        discountType: 'fixed',
        discountAmount: 5,
        minOrderAmount: 0,
        startDate: new Date(Date.now() - 86400000),
        expiryDate: new Date(Date.now() + 86400000),
        usageLimit: 100,
        usedCount: 0,
        perUserLimit: 2,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      } as ICoupon);
      mockOrderRepo.countCouponRedemptions.mockResolvedValue(1);

      const order = await orderService.createOrder(userId, {
        shippingAddress: mockShippingAddress,
        paymentMethod: 'stripe',
        couponCode: ' spring ',
        items: [{ productId: 'prod-1', quantity: 1 }],
      });

      expect(order.couponCode).toBe('SPRING');
      expect(order.discount).toBe(5);
    });

    it.each([
      ['cod', 1],
      ['stripe', 0],
    ] as const)('emails a confirmation for a new %s order %i times', async (method, times) => {
      await orderService.createOrder(userId, {
        shippingAddress: mockShippingAddress,
        paymentMethod: method,
        items: [{ productId: 'prod-1', quantity: 1 }],
      });

      expect(mockNotifications.orderPlaced).toHaveBeenCalledTimes(times);
    });

    it('should throw ValidationError if coupon is expired', async () => {
      const expiredCoupon: ICoupon = {
        id: 'coup-1',
        code: 'EXPIRED',
        discountType: 'fixed',
        discountAmount: 10,
        minOrderAmount: 0,
        startDate: new Date(Date.now() - 172800000),
        expiryDate: new Date(Date.now() - 86400000),
        usageLimit: 100,
        usedCount: 0,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockCouponRepo.findByCode.mockResolvedValue(expiredCoupon);

      await expect(
        orderService.createOrder(userId, {
          shippingAddress: mockShippingAddress,
          paymentMethod: 'stripe',
          couponCode: 'EXPIRED',
          items: [{ productId: 'prod-1', quantity: 1 }],
        }),
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('getUserOrders', () => {
    it('should return paginated user orders', async () => {
      mockOrderRepo.findByUserId.mockResolvedValue({
        orders: [mockOrder],
        total: 1,
      });

      const result = await orderService.getUserOrders(userId, { page: 1, limit: 10 });
      expect(result.orders).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
    });
  });

  describe('getOrderById', () => {
    it('should return order for owner', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...mockOrder });

      const result = await orderService.getOrderById(userId, 'order-1', false);
      expect(result.id).toBe('order-1');
    });

    it('should return order for admin even if not owner', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...mockOrder, userId: 'other-user' });

      const result = await orderService.getOrderById(userId, 'order-1', true);
      expect(result.id).toBe('order-1');
    });

    it('should throw AuthorizationError if not owner and not admin', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...mockOrder, userId: 'other-user' });

      await expect(orderService.getOrderById(userId, 'order-1', false)).rejects.toThrow(
        AuthorizationError,
      );
    });

    it('should throw NotFoundError if order does not exist', async () => {
      mockOrderRepo.findById.mockResolvedValue(null);

      await expect(orderService.getOrderById(userId, 'non-existent', false)).rejects.toThrow(
        NotFoundError,
      );
    });
  });

  describe('cancelOrder', () => {
    it('leaves inventory reserved when Stripe cannot expire checkout', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...mockOrder });
      findPaymentForOrder.mockResolvedValue({ stripeSessionId: 'cs_fixture' });
      expireCheckoutSession.mockRejectedValue(new Error('Checkout already completed'));

      await expect(orderService.cancelOrder(userId, mockOrder.id, {})).rejects.toThrow(
        'Checkout already completed',
      );
      expect(expireCheckoutSession).toHaveBeenCalledWith('cs_fixture');
      expect(mockProductRepo.updateStock).not.toHaveBeenCalled();
    });

    it('should cancel pending order and restore stock', async () => {
      mockOrderRepo.findById.mockResolvedValue({
        ...mockOrder,
        orderStatus: OrderStatus.PENDING,
      });

      const result = await orderService.cancelOrder(userId, 'order-1', {
        reason: 'Changed my mind',
      });

      expect(result.orderStatus).toBe(OrderStatus.CANCELLED);
      expect(mockProductRepo.updateStock).toHaveBeenCalledWith('prod-1', 12, undefined);
      expect(mockNotifications.orderStatusChanged).toHaveBeenCalledWith(
        'order-1',
        OrderStatus.CANCELLED,
      );
    });

    it('gives back the coupon redemption of a cancelled order', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...mockOrder, couponCode: 'SAVE10' });

      await orderService.cancelOrder(userId, 'order-1', {});

      expect(mockCouponRepo.decrementUsedCount).toHaveBeenCalledWith('SAVE10');
    });

    it('cancels a fully discounted order without a refund', async () => {
      mockOrderRepo.findById.mockResolvedValue({
        ...mockOrder,
        orderStatus: OrderStatus.PROCESSING,
        paymentStatus: PaymentStatus.PAID,
        totalAmount: 0,
        couponCode: 'FREE',
      });
      findPaymentForOrder.mockResolvedValue({ stripeSessionId: 'cs_completed' });
      expireCheckoutSession.mockRejectedValue(new Error('Checkout has completed'));

      const result = await orderService.cancelOrder(userId, 'order-1', {});

      expect(result.orderStatus).toBe(OrderStatus.CANCELLED);
      expect(mockProductRepo.updateStock).toHaveBeenCalledWith('prod-1', 12, undefined);
      expect(mockCouponRepo.decrementUsedCount).toHaveBeenCalledWith('FREE');
    });

    it('should throw ValidationError when attempting to cancel shipped order', async () => {
      mockOrderRepo.findById.mockResolvedValue({
        ...mockOrder,
        orderStatus: OrderStatus.SHIPPED,
      });

      await expect(orderService.cancelOrder(userId, 'order-1', {})).rejects.toThrow(
        ValidationError,
      );
    });
  });

  describe('admin operations', () => {
    it('should return all orders for admin', async () => {
      mockOrderRepo.findAll.mockResolvedValue({ orders: [mockOrder], total: 1 });

      const result = await orderService.getAllOrdersAdmin({ page: 1, limit: 10 });
      expect(result.orders).toHaveLength(1);
    });

    it('should update order status to SHIPPED with tracking number', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...mockOrder, paymentStatus: PaymentStatus.PAID });

      const result = await orderService.updateOrderStatusAdmin('order-1', {
        status: OrderStatus.SHIPPED,
        trackingNumber: 'TRK-987654321',
      });

      expect(result.orderStatus).toBe(OrderStatus.SHIPPED);
      expect(mockNotifications.orderStatusChanged).toHaveBeenCalledWith(
        'order-1',
        OrderStatus.SHIPPED,
      );
    });

    it('rejects shipment for an unpaid online order', async () => {
      mockOrderRepo.findById.mockResolvedValue({
        ...mockOrder,
        paymentStatus: PaymentStatus.PENDING,
      });

      await expect(
        orderService.updateOrderStatusAdmin(mockOrder.id, { status: OrderStatus.SHIPPED }),
      ).rejects.toThrow('Confirm online payment before shipping');
      expect(mockOrderRepo.update).not.toHaveBeenCalled();
    });

    it('returns the stock of a refunded order when it is cancelled', async () => {
      mockOrderRepo.findById.mockResolvedValue({
        ...mockOrder,
        orderStatus: OrderStatus.REFUNDED,
        paymentStatus: PaymentStatus.REFUNDED,
      });
      findPaymentForOrder.mockResolvedValue({ stripeSessionId: 'cs_completed' });
      expireCheckoutSession.mockRejectedValue(new Error('Checkout has completed'));

      const result = await orderService.updateOrderStatusAdmin(mockOrder.id, {
        status: OrderStatus.CANCELLED,
      });

      expect(result.orderStatus).toBe(OrderStatus.CANCELLED);
      expect(mockNotifications.orderStatusChanged).toHaveBeenCalledTimes(1);
      expect(mockProductRepo.updateStock).toHaveBeenCalledWith('prod-1', 12, undefined);
    });

    it('leaves the stock of a delivered order to its return', async () => {
      mockOrderRepo.findById.mockResolvedValue({
        ...mockOrder,
        orderStatus: OrderStatus.REFUNDED,
        paymentStatus: PaymentStatus.REFUNDED,
        statusHistory: [{ status: OrderStatus.DELIVERED, changedAt: new Date() }],
      });

      await expect(
        orderService.updateOrderStatusAdmin(mockOrder.id, { status: OrderStatus.CANCELLED }),
      ).rejects.toThrow('Use a return');
      expect(mockProductRepo.updateStock).not.toHaveBeenCalled();
    });

    it('refuses to cancel a paid order', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...mockOrder, paymentStatus: PaymentStatus.PAID });

      await expect(
        orderService.updateOrderStatusAdmin(mockOrder.id, { status: OrderStatus.CANCELLED }),
      ).rejects.toThrow('Refund the paid order');
      expect(mockProductRepo.updateStock).not.toHaveBeenCalled();
    });

    it.each([
      [OrderStatus.SHIPPED, OrderStatus.PENDING],
      [OrderStatus.SHIPPED, OrderStatus.PROCESSING],
      [OrderStatus.PROCESSING, OrderStatus.REFUNDED],
      [OrderStatus.REFUNDED, OrderStatus.PROCESSING],
      [OrderStatus.REFUNDED, OrderStatus.SHIPPED],
    ])('refuses to move an order from %s to %s', async (orderStatus, status) => {
      mockOrderRepo.findById.mockResolvedValue({
        ...mockOrder,
        orderStatus,
        paymentStatus: PaymentStatus.PAID,
      });

      await expect(orderService.updateOrderStatusAdmin(mockOrder.id, { status })).rejects.toThrow(
        ValidationError,
      );
      expect(mockOrderRepo.update).not.toHaveBeenCalled();
    });

    it('adds a tracking number without changing the status', async () => {
      mockOrderRepo.findById.mockResolvedValue({
        ...mockOrder,
        orderStatus: OrderStatus.SHIPPED,
        paymentStatus: PaymentStatus.PAID,
      });

      await orderService.updateOrderStatusAdmin(mockOrder.id, {
        status: OrderStatus.SHIPPED,
        trackingNumber: 'TRK-2',
      });
      expect(mockOrderRepo.update).toHaveBeenCalledWith(
        mockOrder.id,
        expect.objectContaining({ trackingNumber: 'TRK-2' }),
      );
      expect(mockNotifications.orderStatusChanged).not.toHaveBeenCalled();
    });

    it('should reject status change if order is already DELIVERED', async () => {
      mockOrderRepo.findById.mockResolvedValue({
        ...mockOrder,
        orderStatus: OrderStatus.DELIVERED,
      });

      await expect(
        orderService.updateOrderStatusAdmin('order-1', {
          status: OrderStatus.PROCESSING,
        }),
      ).rejects.toThrow(ValidationError);
    });
  });
});
