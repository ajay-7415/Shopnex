import { randomUUID } from 'crypto';
import { inject, injectable } from 'tsyringe';
import { IReturnRepository } from '../interfaces/IReturnRepository';
import { IOrderRepository } from '../interfaces/IOrderRepository';
import { IProductRepository } from '../interfaces/IProductRepository';
import { IPaymentRepository } from '../interfaces/IPaymentRepository';
import { ITransactionRunner } from '../interfaces/ITransactionRunner';
import { CreateReturnDto, ReturnListQueryDto } from '../dtos/return.dto';
import { IReturnItem, IReturnRequest, ReturnStatus } from '../../domain/entities/ReturnRequest';
import { ReturnPolicy } from '../../domain/services/ReturnPolicy';
import { PaymentMethod } from '../../domain/enums/PaymentMethod';
import { AuthorizationError, NotFoundError, ValidationError } from '../../shared/errors';
import { PaymentService } from './PaymentService';
import { NotificationService } from './NotificationService';

export interface PagedReturns {
  returns: IReturnRequest[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/**
 * Customer returns: request, admin review, receipt of the goods, and refund.
 * Every status change is conditional on the current status, so two admins
 * acting on the same return can never both succeed.
 */
@injectable()
export class ReturnService {
  constructor(
    @inject('IReturnRepository') private readonly returns: IReturnRepository,
    @inject('IOrderRepository')
    private readonly orders: Pick<IOrderRepository, 'findById' | 'update'>,
    @inject('IProductRepository')
    private readonly products: Pick<IProductRepository, 'findById' | 'updateStock'>,
    @inject('IPaymentRepository')
    private readonly payments: Pick<IPaymentRepository, 'findByOrderId'>,
    @inject(PaymentService) private readonly paymentService: Pick<PaymentService, 'processRefund'>,
    @inject('ITransactionRunner') private readonly transactions: ITransactionRunner,
    @inject(NotificationService)
    private readonly notifications: Pick<NotificationService, 'returnStatusChanged'>,
  ) {}

  async requestReturn(
    userId: string,
    orderId: string,
    dto: CreateReturnDto,
  ): Promise<IReturnRequest> {
    return this.transactions.run(async () => {
      const order = await this.orders.findById(orderId);
      if (!order) throw new NotFoundError('Order');
      if (order.userId !== userId) {
        throw new AuthorizationError('Access denied: You do not own this order');
      }
      ReturnPolicy.assertEligible(order);

      // Two requests only read each other's returns, which MongoDB does not see as a conflict.
      // Writing the order makes the later one retry, and then it counts the earlier one.
      await this.orders.update(order.id, { checkoutRevision: randomUUID() });
      const earlier = await this.returns.findByOrderId(order.id);
      const items = ReturnPolicy.buildItems(order, dto.items, earlier);
      const created = await this.returns.create({
        returnNumber: `RMA-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
        orderId: order.id,
        orderNumber: order.orderNumber,
        userId,
        items,
        reason: dto.reason,
        customerNote: dto.note ?? null,
        status: ReturnStatus.REQUESTED,
        refundAmount: ReturnPolicy.totalRefund(items),
        refundMethod: null,
        refundReference: null,
        restocked: false,
        statusHistory: [{ status: ReturnStatus.REQUESTED, note: null, changedAt: new Date() }],
      });
      await this.notifications.returnStatusChanged(created.id, ReturnStatus.REQUESTED);
      return created;
    });
  }

  async getForUser(userId: string, returnId: string, isAdmin = false): Promise<IReturnRequest> {
    const found = await this.returns.findById(returnId);
    if (!found) throw new NotFoundError('Return');
    if (!isAdmin && found.userId !== userId) {
      throw new AuthorizationError('Access denied: You do not own this return');
    }
    return found;
  }

  async listForUser(userId: string, query: ReturnListQueryDto): Promise<PagedReturns> {
    const { page, limit } = this.paging(query);
    const result = await this.returns.findByUserId(userId, { status: query.status, page, limit });
    return this.paged(result, page, limit);
  }

  async listAll(query: ReturnListQueryDto): Promise<PagedReturns> {
    const { page, limit } = this.paging(query);
    const result = await this.returns.findAll({ status: query.status, page, limit });
    return this.paged(result, page, limit);
  }

  async cancel(userId: string, returnId: string): Promise<IReturnRequest> {
    return this.transactions.run(async () => {
      const current = await this.getForUser(userId, returnId);
      return this.move(current, ReturnStatus.CANCELLED, 'Cancelled by customer');
    });
  }

  async approve(returnId: string, note?: string): Promise<IReturnRequest> {
    return this.transactions.run(async () =>
      this.move(await this.load(returnId), ReturnStatus.APPROVED, note ?? null),
    );
  }

  async reject(returnId: string, note: string): Promise<IReturnRequest> {
    return this.transactions.run(async () =>
      this.move(await this.load(returnId), ReturnStatus.REJECTED, note),
    );
  }

  /** Records that the goods arrived; optionally puts them back on sale. */
  async receive(returnId: string, restock: boolean, note?: string): Promise<IReturnRequest> {
    return this.transactions.run(async () => {
      const current = await this.load(returnId);
      const updated = await this.move(current, ReturnStatus.RECEIVED, note ?? null, {
        restocked: restock,
      });
      if (restock) await this.restock(current.items);
      return updated;
    });
  }

  /**
   * Refunds a received return. Card payments go back through Stripe, keyed so a
   * retry never refunds twice; cash-on-delivery refunds are recorded as paid
   * out by hand with the admin's reference.
   */
  async refund(returnId: string, reference?: string): Promise<IReturnRequest> {
    const current = await this.load(returnId);
    ReturnPolicy.assertTransition(current.status, ReturnStatus.REFUNDED);
    const order = await this.orders.findById(current.orderId);
    if (!order) throw new NotFoundError('Order');

    if (order.paymentMethod === PaymentMethod.CASH_ON_DELIVERY) {
      if (!reference) {
        throw new ValidationError('Add a reference for the cash refund you paid out');
      }
      return this.markRefunded(current, 'manual', reference);
    }

    const payment = await this.payments.findByOrderId(order.id);
    if (!payment) throw new ValidationError('The order has no paid card payment to refund');
    const refunded = await this.paymentService.processRefund(
      payment.id,
      { amount: current.refundAmount, reason: `Return ${current.returnNumber}` },
      `return_${current.id}`,
    );
    return this.markRefunded(current, 'stripe', refunded.refundId ?? null);
  }

  private markRefunded(
    current: IReturnRequest,
    refundMethod: IReturnRequest['refundMethod'],
    refundReference: string | null,
  ): Promise<IReturnRequest> {
    return this.transactions.run(() =>
      this.move(current, ReturnStatus.REFUNDED, null, { refundMethod, refundReference }),
    );
  }

  private async load(returnId: string): Promise<IReturnRequest> {
    const found = await this.returns.findById(returnId);
    if (!found) throw new NotFoundError('Return');
    return found;
  }

  /** Call inside a transaction, so that the customer's email is queued with the change. */
  private async move(
    current: IReturnRequest,
    next: ReturnStatus,
    note: string | null,
    extra: Partial<IReturnRequest> = {},
  ): Promise<IReturnRequest> {
    ReturnPolicy.assertTransition(current.status, next);
    const updated = await this.returns.updateIfStatus(current.id, current.status, {
      ...extra,
      status: next,
      statusHistory: [...current.statusHistory, { status: next, note, changedAt: new Date() }],
    });
    if (!updated) {
      throw new ValidationError('This return was changed by someone else. Reload and try again.');
    }
    await this.notifications.returnStatusChanged(updated.id, next);
    return updated;
  }

  private async restock(items: IReturnItem[]): Promise<void> {
    for (const item of items) {
      const product = await this.products.findById(item.productId);
      if (!product) continue;
      const variant = product.variants?.find((candidate) => candidate.id === item.variantId);
      if (item.variantId && !variant) continue;
      await this.products.updateStock(
        product.id,
        (variant?.stock ?? product.stock) + item.quantity,
        variant?.id,
      );
    }
  }

  private paging(query: ReturnListQueryDto) {
    return {
      page: Math.max(1, query.page ?? 1),
      limit: Math.min(100, Math.max(1, query.limit ?? 10)),
    };
  }

  private paged(
    result: { returns: IReturnRequest[]; total: number },
    page: number,
    limit: number,
  ): PagedReturns {
    return { ...result, page, limit, totalPages: Math.ceil(result.total / limit) || 1 };
  }
}
