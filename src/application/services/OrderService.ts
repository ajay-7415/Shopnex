import { PaymentMethod } from '../../domain/enums/PaymentMethod';
import { ITransactionRunner } from '../interfaces/ITransactionRunner';
import { injectable, inject } from 'tsyringe';
import { IOrderRepository } from '../interfaces/IOrderRepository';
import { CustomerNotifier } from './CustomerNotifier';
import { OrderCancellationService } from './OrderCancellationService';
import { IProductRepository } from '../interfaces/IProductRepository';
import { ICartRepository } from '../interfaces/ICartRepository';
import { ICouponRepository } from '../interfaces/ICouponRepository';
import { IOrder, IOrderItem } from '../../domain/entities/Order';
import { OrderStatus } from '../../domain/enums/OrderStatus';
import { PaymentStatus } from '../../domain/enums/PaymentStatus';
import { ProductStatus, STOREFRONT_PRODUCT_STATUSES } from '../../domain/enums/ProductStatus';
import {
  CreateOrderDto,
  UpdateOrderStatusDto,
  CancelOrderDto,
  OrderQueryDto,
} from '../dtos/order.dto';
import { NotFoundError, ValidationError, AuthorizationError } from '../../shared/errors/AppError';
import { canChangeStatus, isFinalStatus } from '../../domain/services/orderTransitions';
import { OrderPricingCalculator } from '../../domain/services/OrderPricingCalculator';

@injectable()
export class OrderService {
  constructor(
    @inject('IOrderRepository')
    private readonly orderRepository: IOrderRepository,
    @inject('IProductRepository')
    private readonly productRepository: IProductRepository,
    @inject('ICartRepository')
    private readonly cartRepository: ICartRepository,
    @inject('ICouponRepository')
    private readonly couponRepository: ICouponRepository,
    @inject('ITransactionRunner')
    private readonly transactions: ITransactionRunner,
    @inject(OrderCancellationService)
    private readonly cancellation: OrderCancellationService,
    @inject(CustomerNotifier)
    private readonly notifier: Pick<CustomerNotifier, 'orderConfirmed' | 'orderStatusChanged'>,
  ) {}

  async createOrder(userId: string, dto: CreateOrderDto): Promise<IOrder> {
    const order = await this.placeOrder(userId, dto);
    // An online order is confirmed when its payment arrives.
    if (order.paymentMethod === PaymentMethod.CASH_ON_DELIVERY) this.notifier.orderConfirmed(order);
    return order;
  }

  private async placeOrder(userId: string, dto: CreateOrderDto): Promise<IOrder> {
    return this.transactions.run(async () => {
      const fromCart = !dto.items?.length;
      const items = fromCart ? (await this.cartRepository.findByUserId(userId))?.items : dto.items;
      if (!items?.length) {
        throw new ValidationError('Cannot create an order with an empty cart');
      }

      const orderItems: IOrderItem[] = [];
      const categoryIds = new Set<string>();
      for (const item of items) {
        if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
          throw new ValidationError('Order item quantity must be a positive integer');
        }
        const product = await this.productRepository.findById(item.productId);
        if (
          !product ||
          !product.isActive ||
          !STOREFRONT_PRODUCT_STATUSES.includes(product.status)
        ) {
          throw new NotFoundError(`Product '${item.productId}' not found`);
        }
        if (product.status === ProductStatus.OUT_OF_STOCK) {
          throw new ValidationError(`Product '${product.name}' is out of stock`);
        }
        if (product.categoryId) categoryIds.add(product.categoryId);
        const variant = product.variants?.find(
          (candidate) => candidate.id === item.variantId || candidate.sku === item.variantId,
        );
        if (!variant && (item.variantId || product.variants?.length)) {
          throw new ValidationError(`Select a valid variant for '${product.name}'`);
        }
        const stock = variant?.stock ?? product.stock;
        if (stock < item.quantity) {
          throw new ValidationError(
            `Insufficient stock for '${product.name}'. Available: ${stock}, requested: ${item.quantity}`,
          );
        }
        const price = variant?.price ?? product.price;
        const updated = await this.productRepository.updateStock(
          product.id,
          stock - item.quantity,
          variant?.id,
        );
        if (!updated) {
          throw new ValidationError(`Could not reserve stock for '${product.name}'`);
        }
        orderItems.push({
          productId: product.id,
          variantId: variant?.id ?? null,
          name: product.name,
          sku: variant?.sku ?? product.sku,
          price,
          quantity: item.quantity,
          image: product.images?.[0],
          itemTotal: OrderPricingCalculator.calculateItemTotal(price, item.quantity),
        });
      }

      const subtotal = Number(orderItems.reduce((acc, curr) => acc + curr.itemTotal, 0).toFixed(2));
      let discount = 0;
      let appliedCouponCode: string | null = null;

      if (dto.couponCode) {
        const coupon = await this.couponRepository.findByCode(dto.couponCode);
        const redemptionsByUser = coupon
          ? await this.orderRepository.countCouponRedemptions(userId, coupon.code)
          : 0;
        OrderPricingCalculator.validateCoupon(
          coupon,
          subtotal,
          [...categoryIds],
          orderItems.map((item) => item.productId),
          redemptionsByUser,
        );
        appliedCouponCode = coupon.code;
        discount = OrderPricingCalculator.calculateCouponDiscount(coupon, subtotal);
        await this.couponRepository.incrementUsedCount(coupon.id);
      }

      const pricing = OrderPricingCalculator.calculateOrderPricing(subtotal, discount);
      const orderNumber = `ORD-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

      const order = await this.orderRepository.create({
        orderNumber,
        userId,
        items: orderItems,
        shippingAddress: dto.shippingAddress,
        paymentMethod: dto.paymentMethod || PaymentMethod.STRIPE,
        paymentStatus: PaymentStatus.PENDING,
        orderStatus: OrderStatus.PENDING,
        subtotal,
        discount,
        couponCode: appliedCouponCode,
        shippingFee: pricing.shippingFee,
        tax: pricing.tax,
        totalAmount: pricing.totalAmount,
        notes: dto.notes || null,
        statusHistory: [
          {
            status: OrderStatus.PENDING,
            comment: 'Order placed successfully',
            changedAt: new Date(),
          },
        ],
      });

      if (fromCart) {
        await this.cartRepository.clear(userId);
      }
      return order;
    });
  }

  async getUserOrders(
    userId: string,
    query: OrderQueryDto,
  ): Promise<{ orders: IOrder[]; total: number; page: number; limit: number; totalPages: number }> {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 10));
    const { orders, total } = await this.orderRepository.findByUserId(userId, {
      ...query,
      page,
      limit,
    });

    return {
      orders,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async getOrderById(userId: string, orderId: string, isAdmin = false): Promise<IOrder> {
    const order = await this.orderRepository.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    if (!isAdmin && order.userId !== userId) {
      throw new AuthorizationError('Access denied: You do not own this order');
    }
    return order;
  }

  async cancelOrder(userId: string, orderId: string, dto: CancelOrderDto): Promise<IOrder> {
    return this.transactions.run(async () => {
      const order = await this.orderRepository.findById(orderId);
      if (!order) {
        throw new NotFoundError('Order not found');
      }
      if (order.userId !== userId) {
        throw new AuthorizationError('Access denied: You do not own this order');
      }

      if (
        order.orderStatus !== OrderStatus.PENDING &&
        order.orderStatus !== OrderStatus.PROCESSING
      ) {
        throw new ValidationError(`Cannot cancel an order in '${order.orderStatus}' status`);
      }

      return this.cancellation.cancel(order, {}, dto.reason || 'Cancelled by customer');
    });
  }

  async getAllOrdersAdmin(
    query: OrderQueryDto,
  ): Promise<{ orders: IOrder[]; total: number; page: number; limit: number; totalPages: number }> {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 10));
    const { orders, total } = await this.orderRepository.findAll({
      ...query,
      page,
      limit,
    });

    return {
      orders,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async updateOrderStatusAdmin(orderId: string, dto: UpdateOrderStatusDto): Promise<IOrder> {
    let previousStatus: OrderStatus | undefined;
    const updated = await this.transactions.run(async () => {
      const order = await this.orderRepository.findById(orderId);
      if (!order) {
        throw new NotFoundError('Order not found');
      }
      previousStatus = order.orderStatus;

      if (isFinalStatus(order.orderStatus)) {
        throw new ValidationError(
          `Cannot change status of an order that is already '${order.orderStatus}'`,
        );
      }

      if (!canChangeStatus(order.orderStatus, dto.status)) {
        throw new ValidationError(
          dto.status === OrderStatus.REFUNDED
            ? 'Refund the payment to mark an order as refunded'
            : `Cannot change an order from '${order.orderStatus}' to '${dto.status}'`,
        );
      }

      const comment = dto.comment || `Status updated to ${dto.status} by admin`;
      const tracking =
        dto.trackingNumber !== undefined ? { trackingNumber: dto.trackingNumber } : {};
      if (dto.status === OrderStatus.CANCELLED) {
        return this.cancellation.cancel(order, tracking, comment);
      }

      const updatePayload: Partial<IOrder> = {
        ...tracking,
        orderStatus: dto.status,
        statusHistory: [
          ...order.statusHistory,
          { status: dto.status, comment, changedAt: new Date() },
        ],
      };

      if (
        dto.status === OrderStatus.SHIPPED &&
        order.paymentMethod !== PaymentMethod.CASH_ON_DELIVERY &&
        order.paymentStatus !== PaymentStatus.PAID
      ) {
        throw new ValidationError('Confirm online payment before shipping');
      }

      if (dto.status === OrderStatus.DELIVERED) {
        if (order.paymentMethod === PaymentMethod.CASH_ON_DELIVERY) {
          if (order.orderStatus !== OrderStatus.SHIPPED) {
            throw new ValidationError('Ship the cash-on-delivery order before recording delivery');
          }
          updatePayload.paymentStatus = PaymentStatus.PAID;
        } else if (order.paymentStatus !== PaymentStatus.PAID) {
          throw new ValidationError('Confirm online payment before recording delivery');
        }
      }

      return (await this.orderRepository.update(orderId, updatePayload))!;
    });
    if (updated.orderStatus !== previousStatus) this.notifier.orderStatusChanged(updated);
    return updated;
  }
}
