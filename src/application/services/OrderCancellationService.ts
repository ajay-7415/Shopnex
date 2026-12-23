import { inject, injectable } from 'tsyringe';
import { IOrder, IOrderItem } from '../../domain/entities/Order';
import { OrderStatus } from '../../domain/enums/OrderStatus';
import { PaymentMethod } from '../../domain/enums/PaymentMethod';
import { PaymentStatus } from '../../domain/enums/PaymentStatus';
import { ReturnPolicy } from '../../domain/services/ReturnPolicy';
import { StripeProvider } from '../../infrastructure/payment/StripeProvider';
import { NotFoundError, ValidationError } from '../../shared/errors';
import { ICouponRepository } from '../interfaces/ICouponRepository';
import { IOrderRepository } from '../interfaces/IOrderRepository';
import { IPaymentRepository } from '../interfaces/IPaymentRepository';
import { IProductRepository } from '../interfaces/IProductRepository';
import { NotificationService } from './NotificationService';

/** Cancels an order and gives back everything it reserved. */
@injectable()
export class OrderCancellationService {
  constructor(
    @inject('IOrderRepository')
    private readonly orderRepository: Pick<IOrderRepository, 'update'>,
    @inject('IProductRepository')
    private readonly productRepository: Pick<IProductRepository, 'findById' | 'updateStock'>,
    @inject('ICouponRepository')
    private readonly couponRepository: Pick<ICouponRepository, 'decrementUsedCount'>,
    @inject('IPaymentRepository')
    private readonly paymentRepository: Pick<IPaymentRepository, 'findByOrderId'>,
    @inject(StripeProvider)
    private readonly stripeProvider: Pick<StripeProvider, 'expireCheckoutSession'>,
    @inject(NotificationService)
    private readonly notifications: Pick<NotificationService, 'orderStatusChanged'>,
  ) {}

  /** Call inside the transaction that read `order`. */
  async cancel(order: IOrder, changes: Partial<IOrder>, comment: string): Promise<IOrder> {
    // A fully discounted order is paid without money changing hands, so there is nothing to refund.
    if (order.paymentStatus === PaymentStatus.PAID && order.totalAmount > 0) {
      throw new ValidationError('Refund the paid order before releasing stock');
    }
    // Delivered goods come back through a return, which restocks what actually arrived.
    if (ReturnPolicy.deliveredAt(order)) {
      throw new ValidationError('Use a return to put delivered items back in stock');
    }

    const cancelled = await this.orderRepository.update(order.id, {
      ...changes,
      orderStatus: OrderStatus.CANCELLED,
      statusHistory: [
        ...order.statusHistory,
        { status: OrderStatus.CANCELLED, comment, changedAt: new Date() },
      ],
    });
    if (!cancelled) throw new NotFoundError('Order');

    await this.closeCheckout(order);
    await this.restoreStock(order.items);
    if (order.couponCode) await this.couponRepository.decrementUsedCount(order.couponCode);
    await this.notifications.orderStatusChanged(order.id, OrderStatus.CANCELLED);
    return cancelled;
  }

  private async closeCheckout(order: IOrder): Promise<void> {
    // The checkout of a paid or refunded order has completed: there is no session left to expire.
    const isCompleted = [PaymentStatus.PAID, PaymentStatus.REFUNDED].includes(order.paymentStatus);
    if (order.paymentMethod !== PaymentMethod.STRIPE || isCompleted) return;
    const payment = await this.paymentRepository.findByOrderId(order.id);
    if (payment?.stripeSessionId) {
      await this.stripeProvider.expireCheckoutSession(payment.stripeSessionId);
    }
  }

  private async restoreStock(items: IOrderItem[]): Promise<void> {
    for (const item of items) {
      const product = await this.productRepository.findById(item.productId);
      if (!product) continue;
      const variant = product.variants?.find((candidate) => candidate.id === item.variantId);
      if (item.variantId && !variant) continue;
      await this.productRepository.updateStock(
        product.id,
        (variant?.stock ?? product.stock) + item.quantity,
        variant?.id,
      );
    }
  }
}
