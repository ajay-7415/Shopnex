import { randomUUID } from 'crypto';
import { inject, injectable } from 'tsyringe';
import { IPaymentRepository } from '../interfaces/IPaymentRepository';
import { ITransactionRunner } from '../interfaces/ITransactionRunner';
import { IWebhookReceiptStore } from '../interfaces/IWebhookReceiptStore';
import { IOrderRepository } from '../interfaces/IOrderRepository';
import { CustomerNotifier } from './CustomerNotifier';
import { IOrder } from '../../domain/entities/Order';
import { StripeProvider } from '../../infrastructure/payment/StripeProvider';
import { PaymentMethod } from '../../domain/enums/PaymentMethod';
import { PaymentStatus } from '../../domain/enums/PaymentStatus';
import { isAdminRole } from '../../domain/enums/UserRole';
import { OrderStatus } from '../../domain/enums/OrderStatus';
import {
  CreateCheckoutSessionDto,
  RefundPaymentDto,
  PaymentResponseDto,
  CheckoutSessionResponseDto,
} from '../dtos/payment.dto';
import { AppError, NotFoundError, AuthorizationError, ValidationError } from '../../shared/errors';
import { logger } from '../../shared/logger/Logger';

@injectable()
export class PaymentService {
  constructor(
    @inject('IPaymentRepository')
    private paymentRepository: IPaymentRepository,
    @inject('IOrderRepository')
    private orderRepository: IOrderRepository,
    private stripeProvider: StripeProvider,
    @inject('IWebhookReceiptStore')
    private webhookReceipts: IWebhookReceiptStore,
    @inject('ITransactionRunner')
    private transactions: ITransactionRunner,
    @inject(CustomerNotifier)
    private notifier: Pick<CustomerNotifier, 'orderConfirmed'>,
  ) {}

  async createCheckoutSession(
    userId: string,
    userEmail: string,
    dto: CreateCheckoutSessionDto,
  ): Promise<CheckoutSessionResponseDto> {
    return this.transactions.run(() => this.registerCheckoutSession(userId, userEmail, dto));
  }

  private async registerCheckoutSession(
    userId: string,
    userEmail: string,
    dto: CreateCheckoutSessionDto,
  ): Promise<CheckoutSessionResponseDto> {
    const order = await this.orderRepository.findById(dto.orderId);
    if (!order) {
      throw new NotFoundError('Order');
    }

    if (order.userId !== userId) {
      throw new AuthorizationError('You are not authorized to pay for this order');
    }

    if (
      order.paymentStatus === PaymentStatus.PAID ||
      order.paymentStatus === PaymentStatus.REFUNDED
    ) {
      throw new AppError('Order has already been paid', 400, 'ORDER_ALREADY_PAID');
    }

    if (order.orderStatus === OrderStatus.CANCELLED) {
      throw new AppError('Cannot pay for a cancelled order', 400, 'ORDER_CANCELLED');
    }

    if (order.paymentMethod !== PaymentMethod.STRIPE) {
      throw new ValidationError('This order does not use Stripe checkout');
    }

    // Write the order before talking to Stripe so a concurrent cancellation must retry.
    await this.orderRepository.update(order.id, { checkoutRevision: randomUUID() });

    let payment = await this.paymentRepository.findByOrderId(order.id);
    if (payment?.status === PaymentStatus.PAID || payment?.status === PaymentStatus.REFUNDED) {
      throw new AppError('Order has already been paid', 400, 'ORDER_ALREADY_PAID');
    }

    const session = await this.stripeProvider.createCheckoutSession({
      orderId: order.id,
      orderNumber: order.orderNumber,
      amount: order.totalAmount,
      currency: 'usd',
      customerEmail: userEmail,
      successUrl: dto.successUrl,
      cancelUrl: dto.cancelUrl,
      previousSessionId: payment?.stripeSessionId,
    });

    if (payment && payment.stripeSessionId !== session.sessionId) {
      payment = await this.paymentRepository.update(payment.id, {
        stripeSessionId: session.sessionId,
        stripePaymentIntentId: session.paymentIntentId,
        status: PaymentStatus.PENDING,
        amount: order.totalAmount,
      });
    } else if (!payment) {
      payment = await this.paymentRepository.create({
        orderId: order.id,
        userId,
        amount: order.totalAmount,
        currency: 'usd',
        paymentMethod: 'stripe',
        status: PaymentStatus.PENDING,
        stripeSessionId: session.sessionId,
        stripePaymentIntentId: session.paymentIntentId,
      });
    }

    if (!payment) throw new NotFoundError('Payment');
    return {
      paymentId: payment.id,
      sessionId: session.sessionId,
      checkoutUrl: session.url,
      orderId: order.id,
      amount: order.totalAmount,
      currency: 'usd',
    };
  }

  async handleSignedWebhook(payload: Buffer, signature: string) {
    const event = this.stripeProvider.constructWebhookEvent(payload, signature);
    let paidOrder: IOrder | undefined;
    await this.webhookReceipts.processOnce(event.id, async () => {
      ({ paidOrder } = await this.handleWebhook(event));
    });
    if (paidOrder) this.notifier.orderConfirmed(paidOrder);
    return { handled: true, eventType: event.type };
  }

  /** `paidOrder` is set when this event is the one that marked the order paid. */
  async handleWebhook(
    event: any,
  ): Promise<{ handled: boolean; eventType: string; paidOrder?: IOrder }> {
    let paidOrder: IOrder | undefined;
    logger.info(`Processing Stripe webhook event: ${event.type}`);

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        // A session whose total is zero completes without a payment.
        if (!['paid', 'no_payment_required'].includes(session.payment_status)) break;
        const payment = await this.paymentRepository.findByStripeSessionId(session.id);

        if (!payment) {
          throw new AppError(
            'Checkout session is awaiting local payment registration',
            503,
            'PAYMENT_NOT_READY',
          );
        }
        if (payment.status !== PaymentStatus.REFUNDED) {
          await this.paymentRepository.update(payment.id, {
            status: PaymentStatus.PAID,
            transactionId:
              typeof session.payment_intent === 'string' ? session.payment_intent : session.id,
            stripePaymentIntentId:
              typeof session.payment_intent === 'string'
                ? session.payment_intent
                : payment.stripePaymentIntentId,
          });

          paidOrder = await this.recordPaidOrder(payment.orderId);
        }
        break;
      }

      case 'payment_intent.succeeded': {
        const pi = event.data.object;
        const payment = await this.paymentRepository.findByPaymentIntentId(pi.id);
        if (payment && payment.status !== PaymentStatus.REFUNDED) {
          await this.paymentRepository.update(payment.id, {
            status: PaymentStatus.PAID,
            transactionId: pi.id,
          });
          paidOrder = await this.recordPaidOrder(payment.orderId);
        }
        break;
      }

      case 'payment_intent.payment_failed': {
        const pi = event.data.object;
        const payment = await this.paymentRepository.findByPaymentIntentId(pi.id);
        if (payment && [PaymentStatus.PENDING, PaymentStatus.FAILED].includes(payment.status)) {
          await this.paymentRepository.update(payment.id, {
            status: PaymentStatus.FAILED,
          });
          await this.orderRepository.update(payment.orderId, {
            paymentStatus: PaymentStatus.FAILED,
          });
        }
        break;
      }

      case 'charge.refunded': {
        const charge = event.data.object;
        const piId = charge.payment_intent;
        const payment = piId ? await this.paymentRepository.findByPaymentIntentId(piId) : null;
        if (payment) {
          const refundAmount = charge.amount_refunded / 100;
          if (refundAmount >= (payment.refundAmount ?? 0)) {
            await this.recordRefund(payment.id, payment.orderId, payment.amount, refundAmount);
          }
        }
        break;
      }

      default:
        logger.debug(`Unhandled webhook event type: ${event.type}`);
    }

    return { handled: true, eventType: event.type, ...(paidOrder ? { paidOrder } : {}) };
  }

  async processRefund(
    paymentId: string,
    dto: RefundPaymentDto,
    idempotencyKey?: string,
  ): Promise<PaymentResponseDto> {
    if (idempotencyKey !== undefined && !/^[A-Za-z0-9_-]{1,128}$/.test(idempotencyKey)) {
      throw new ValidationError(
        'Idempotency-Key must contain 1 to 128 letters, digits, underscores, or hyphens',
      );
    }
    const payment = await this.paymentRepository.findById(paymentId);
    if (!payment) {
      throw new NotFoundError('Payment');
    }

    if (payment.status !== PaymentStatus.PAID) {
      throw new AppError(
        'Only completed/paid payments can be refunded',
        400,
        'INVALID_PAYMENT_STATUS',
      );
    }

    const paidCents = Math.round(payment.amount * 100);
    const refundedCents = Math.round((payment.refundAmount ?? 0) * 100);
    const remainingCents = paidCents - refundedCents;
    const requestedCents = dto.amount === undefined ? remainingCents : Math.round(dto.amount * 100);
    if (requestedCents <= 0 || requestedCents > remainingCents) {
      throw new ValidationError('Refund amount must be positive and within the remaining balance');
    }

    const piId = payment.stripePaymentIntentId || payment.transactionId;
    if (!piId?.startsWith('pi_')) {
      throw new ValidationError('Payment has no Stripe payment intent');
    }
    const refundResult = idempotencyKey
      ? await this.stripeProvider.createRefund(
          piId,
          requestedCents / 100,
          `refund:${payment.id}:${idempotencyKey}`,
        )
      : await this.stripeProvider.createRefund(piId, requestedCents / 100);
    if (refundResult.status !== 'succeeded') {
      throw new AppError(
        'Stripe has not confirmed the refund. Check the refund status in Stripe before retrying.',
        409,
        'REFUND_NOT_CONFIRMED',
      );
    }

    return this.transactions.run(async () => {
      const latest = await this.paymentRepository.findById(payment.id);
      if (!latest) throw new NotFoundError('Payment');
      if (latest.refundId === refundResult.refundId) return latest;
      const totalRefunded = Math.max(
        latest.refundAmount ?? 0,
        refundResult.totalRefunded ?? (refundedCents + requestedCents) / 100,
      );
      return this.recordRefund(
        payment.id,
        payment.orderId,
        payment.amount,
        totalRefunded,
        refundResult.refundId,
      );
    });
  }

  private async recordPaidOrder(orderId: string): Promise<IOrder | undefined> {
    const order = await this.orderRepository.findById(orderId);
    if (!order || order.paymentStatus === PaymentStatus.REFUNDED) return undefined;
    if (order.orderStatus === OrderStatus.CANCELLED) {
      logger.error(
        { orderId },
        'Stripe payment recorded for a cancelled order and requires a refund',
      );
      return undefined;
    }

    const updated = await this.orderRepository.update(orderId, {
      paymentStatus: PaymentStatus.PAID,
      ...(order.orderStatus === OrderStatus.PENDING ? { orderStatus: OrderStatus.PROCESSING } : {}),
    });
    // Stripe reports one payment through several events. Only the first one counts.
    return order.paymentStatus === PaymentStatus.PAID ? undefined : (updated ?? undefined);
  }

  private async recordRefund(
    paymentId: string,
    orderId: string,
    originalAmount: number,
    refundAmount: number,
    refundId?: string,
  ): Promise<PaymentResponseDto> {
    const isFullRefund = refundAmount >= originalAmount;
    const updated = await this.paymentRepository.update(paymentId, {
      status: isFullRefund ? PaymentStatus.REFUNDED : PaymentStatus.PAID,
      refundAmount,
      ...(refundId ? { refundId } : {}),
    });
    if (!updated) throw new NotFoundError('Payment');
    if (isFullRefund) {
      const order = await this.orderRepository.findById(orderId);
      await this.orderRepository.update(orderId, {
        paymentStatus: PaymentStatus.REFUNDED,
        ...(order?.orderStatus !== OrderStatus.CANCELLED
          ? { orderStatus: OrderStatus.REFUNDED }
          : {}),
      });
    }
    return updated as PaymentResponseDto;
  }

  async getPaymentById(
    paymentId: string,
    userId: string,
    role: string,
  ): Promise<PaymentResponseDto> {
    const payment = await this.paymentRepository.findById(paymentId);
    if (!payment) {
      throw new NotFoundError('Payment');
    }

    if (!isAdminRole(role) && payment.userId !== userId) {
      throw new AuthorizationError('You do not have access to this payment record');
    }

    return payment as PaymentResponseDto;
  }

  async getPaymentByOrderId(
    orderId: string,
    userId: string,
    role: string,
  ): Promise<PaymentResponseDto> {
    const payment = await this.paymentRepository.findByOrderId(orderId);
    if (!payment) {
      throw new NotFoundError('Payment for this order');
    }

    if (!isAdminRole(role) && payment.userId !== userId) {
      throw new AuthorizationError('You do not have access to this payment record');
    }

    return payment as PaymentResponseDto;
  }
}
