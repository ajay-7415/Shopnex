import { inject, injectable } from 'tsyringe';
import { OrderStatus } from '../../domain/enums/OrderStatus';
import { PaymentStatus } from '../../domain/enums/PaymentStatus';
import { logger } from '../../shared/logger/Logger';
import { IOrderRepository } from '../interfaces/IOrderRepository';
import { ITransactionRunner } from '../interfaces/ITransactionRunner';
import { OrderCancellationService } from './OrderCancellationService';

const BATCH_SIZE = 100;

/**
 * Cancels online orders that were never paid, so abandoned checkouts do not
 * hold stock forever.
 */
@injectable()
export class UnpaidOrderExpiryService {
  constructor(
    @inject('IOrderRepository')
    private readonly orderRepository: Pick<IOrderRepository, 'findById' | 'findUnpaidOnlineIds'>,
    @inject(OrderCancellationService)
    private readonly cancellation: Pick<OrderCancellationService, 'cancel'>,
    @inject('ITransactionRunner')
    private readonly transactions: ITransactionRunner,
  ) {}

  /** Aborting `signal` ends the run after the order in progress. A later run does the rest. */
  async cancelOrdersPlacedBefore(placedBefore: Date, signal?: AbortSignal): Promise<number> {
    let cancelled = 0;
    let afterId: string | undefined;
    while (!signal?.aborted) {
      const ids = await this.orderRepository.findUnpaidOnlineIds(placedBefore, BATCH_SIZE, afterId);
      for (const id of ids) {
        if (signal?.aborted) break;
        if (await this.cancelIfUnpaid(id)) cancelled++;
      }
      if (ids.length < BATCH_SIZE) break;
      afterId = ids[ids.length - 1];
    }
    if (cancelled > 0) logger.info({ cancelled }, 'Cancelled unpaid orders');
    return cancelled;
  }

  private async cancelIfUnpaid(orderId: string): Promise<boolean> {
    try {
      return await this.transactions.run(async () => {
        const order = await this.orderRepository.findById(orderId);
        const isUnpaid =
          order?.orderStatus === OrderStatus.PENDING &&
          (order.paymentStatus === PaymentStatus.PENDING ||
            order.paymentStatus === PaymentStatus.FAILED);
        if (!isUnpaid) return false;
        await this.cancellation.cancel(order, {}, 'Payment was not completed in time');
        return true;
      });
    } catch (err) {
      // Stripe refuses to expire a session that is being paid. Its webhook settles the order.
      logger.warn({ err, orderId }, 'Could not cancel unpaid order');
      return false;
    }
  }
}
