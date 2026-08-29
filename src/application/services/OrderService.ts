import { injectable, inject } from 'tsyringe';
import { IOrderRepository } from '../interfaces/IOrderRepository';
import { IProductRepository } from '../interfaces/IProductRepository';
import { ICartRepository } from '../interfaces/ICartRepository';
import { ICouponRepository } from '../interfaces/ICouponRepository';
import { IOrder, IOrderItem } from '../../domain/entities/Order';
import { OrderStatus } from '../../domain/enums/OrderStatus';
import { PaymentStatus } from '../../domain/enums/PaymentStatus';
import {
  CreateOrderDto,
  UpdateOrderStatusDto,
  CancelOrderDto,
  OrderQueryDto,
} from '../dtos/order.dto';
import {
  NotFoundError,
  ValidationError,
  AuthorizationError,
} from '../../shared/errors/AppError';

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
    private readonly couponRepository: ICouponRepository
  ) {}

  async createOrder(userId: string, dto: CreateOrderDto): Promise<IOrder> {
    const rawItems = dto.items && dto.items.length > 0 ? dto.items : null;
    let orderItems: IOrderItem[] = [];

    if (rawItems) {
      for (const item of rawItems) {
        const product = await this.productRepository.findById(item.productId);
        if (!product) {
          throw new NotFoundError(`Product '${item.productId}' not found`);
        }
        let price = product.price;
        let stock = product.stock;
        let sku = product.sku;

        if (item.variantId && product.variants?.length) {
          const variant = product.variants.find(
            (v) => v.id === item.variantId || v.sku === item.variantId
          );
          if (variant) {
            price = variant.price;
            stock = variant.stock;
            sku = variant.sku;
          }
        }

        if (stock < item.quantity) {
          throw new ValidationError(
            `Insufficient stock for '${product.name}'. Available: ${stock}, requested: ${item.quantity}`
          );
        }

        orderItems.push({
          productId: product.id,
          variantId: item.variantId || null,
          name: product.name,
          sku,
          price,
          quantity: item.quantity,
          image: product.images?.[0],
          itemTotal: Number((price * item.quantity).toFixed(2)),
        });
      }
    } else {
      const cart = await this.cartRepository.findByUserId(userId);
      if (!cart || !cart.items || cart.items.length === 0) {
        throw new ValidationError('Cannot create an order with an empty cart');
      }

      for (const item of cart.items) {
        const product = await this.productRepository.findById(item.productId);
        if (!product) {
          throw new NotFoundError(`Product '${item.productId}' not found`);
        }

        let stock = product.stock;
        if (item.variantId && product.variants?.length) {
          const variant = product.variants.find((v) => v.id === item.variantId);
          if (variant) stock = variant.stock;
        }

        if (stock < item.quantity) {
          throw new ValidationError(
            `Insufficient stock for '${product.name}'. Available: ${stock}, requested: ${item.quantity}`
          );
        }

        orderItems.push({
          productId: item.productId,
          variantId: item.variantId || null,
          name: item.name,
          sku: item.sku,
          price: item.price,
          quantity: item.quantity,
          image: item.image,
          itemTotal: item.itemTotal,
        });
      }
    }

    const subtotal = Number(
      orderItems.reduce((acc, curr) => acc + curr.itemTotal, 0).toFixed(2)
    );
    let discount = 0;
    let appliedCouponCode = dto.couponCode || null;

    if (appliedCouponCode) {
      const coupon = await this.couponRepository.findByCode(appliedCouponCode);
      if (!coupon || !coupon.isActive) {
        throw new ValidationError('Invalid or inactive coupon code');
      }
      const now = new Date();
      if (coupon.startDate && now < new Date(coupon.startDate)) {
        throw new ValidationError('Coupon is not yet active');
      }
      if (now > new Date(coupon.expiryDate)) {
        throw new ValidationError('Coupon code has expired');
      }
      if (coupon.minOrderAmount && subtotal < coupon.minOrderAmount) {
        throw new ValidationError(
          `Coupon requires a minimum order amount of $${coupon.minOrderAmount}`
        );
      }
      if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) {
        throw new ValidationError('Coupon usage limit reached');
      }

      if (coupon.discountType === 'percentage') {
        discount = Number(((subtotal * coupon.discountAmount) / 100).toFixed(2));
        if (coupon.maxDiscountAmount && discount > coupon.maxDiscountAmount) {
          discount = coupon.maxDiscountAmount;
        }
      } else {
        discount = Math.min(subtotal, coupon.discountAmount);
      }

      await this.couponRepository.incrementUsedCount(coupon.id);
    }

    const shippingFee = subtotal >= 100 ? 0 : 10;
    const taxableAmount = Math.max(0, subtotal - discount);
    const tax = Number((taxableAmount * 0.08).toFixed(2));
    const totalAmount = Number((taxableAmount + shippingFee + tax).toFixed(2));

    for (const item of orderItems) {
      const product = await this.productRepository.findById(item.productId);
      if (product) {
        const newStock = Math.max(0, product.stock - item.quantity);
        await this.productRepository.updateStock(
          item.productId,
          newStock,
          item.variantId || undefined
        );
      }
    }

    const orderNumber = `ORD-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const order = await this.orderRepository.create({
      orderNumber,
      userId,
      items: orderItems,
      shippingAddress: dto.shippingAddress,
      paymentMethod: dto.paymentMethod || 'stripe',
      paymentStatus: PaymentStatus.PENDING,
      orderStatus: OrderStatus.PENDING,
      subtotal,
      discount,
      couponCode: appliedCouponCode,
      shippingFee,
      tax,
      totalAmount,
      notes: dto.notes || null,
      statusHistory: [
        {
          status: OrderStatus.PENDING,
          comment: 'Order placed successfully',
          changedAt: new Date(),
        },
      ],
    });

    await this.cartRepository.clear(userId);
    return order;
  }

  async getUserOrders(
    userId: string,
    query: OrderQueryDto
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
      throw new ValidationError(
        `Cannot cancel an order in '${order.orderStatus}' status`
      );
    }

    for (const item of order.items) {
      const product = await this.productRepository.findById(item.productId);
      if (product) {
        const restoredStock = product.stock + item.quantity;
        await this.productRepository.updateStock(
          item.productId,
          restoredStock,
          item.variantId || undefined
        );
      }
    }

    const updatedHistory = [
      ...order.statusHistory,
      {
        status: OrderStatus.CANCELLED,
        comment: dto.reason || 'Cancelled by customer',
        changedAt: new Date(),
      },
    ];

    const updated = await this.orderRepository.update(orderId, {
      orderStatus: OrderStatus.CANCELLED,
      statusHistory: updatedHistory,
    });

    return updated!;
  }

  async getAllOrdersAdmin(
    query: OrderQueryDto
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

  async updateOrderStatusAdmin(
    orderId: string,
    dto: UpdateOrderStatusDto
  ): Promise<IOrder> {
    const order = await this.orderRepository.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    if (
      order.orderStatus === OrderStatus.CANCELLED ||
      order.orderStatus === OrderStatus.DELIVERED
    ) {
      throw new ValidationError(
        `Cannot change status of an order that is already '${order.orderStatus}'`
      );
    }

    if (dto.status === OrderStatus.CANCELLED) {
      for (const item of order.items) {
        const product = await this.productRepository.findById(item.productId);
        if (product) {
          const restoredStock = product.stock + item.quantity;
          await this.productRepository.updateStock(
            item.productId,
            restoredStock,
            item.variantId || undefined
          );
        }
      }
    }

    const updatedHistory = [
      ...order.statusHistory,
      {
        status: dto.status,
        comment: dto.comment || `Status updated to ${dto.status} by admin`,
        changedAt: new Date(),
      },
    ];

    const updatePayload: Partial<IOrder> = {
      orderStatus: dto.status,
      statusHistory: updatedHistory,
    };

    if (dto.trackingNumber !== undefined) {
      updatePayload.trackingNumber = dto.trackingNumber;
    }

    if (dto.status === OrderStatus.DELIVERED) {
      updatePayload.paymentStatus = PaymentStatus.PAID;
    }

    const updated = await this.orderRepository.update(orderId, updatePayload);
    return updated!;
  }
}
