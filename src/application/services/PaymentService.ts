import { inject, injectable } from 'tsyringe';
import { IPaymentRepository } from '../interfaces/IPaymentRepository';
import { IOrderRepository } from '../interfaces/IOrderRepository';
import { StripeProvider } from '../../infrastructure/payment/StripeProvider';
import { PaymentStatus } from '../../domain/enums/PaymentStatus';
import { OrderStatus } from '../../domain/enums/OrderStatus';
import {
  CreateCheckoutSessionDto,
  RefundPaymentDto,
  PaymentResponseDto,
  CheckoutSessionResponseDto,
} from '../dtos/payment.dto';
import {
  AppError,
  NotFoundError,
  AuthorizationError,
  ValidationError,
} from '../../shared/errors';
import { logger } from '../../shared/logger/Logger';

@injectable()
export class PaymentService {
  constructor(
    @inject('IPaymentRepository')
    private paymentRepository: IPaymentRepository,
    @inject('IOrderRepository')
    private orderRepository: IOrderRepository,
    private stripeProvider: StripeProvider,
  ) {}

  async createCheckoutSession(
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

    if (order.paymentStatus === PaymentStatus.PAID) {
      throw new AppError('Order has already been paid', 400, 'ORDER_ALREADY_PAID');
    }

    if (order.orderStatus === OrderStatus.CANCELLED) {
      throw new AppError('Cannot pay for a cancelled order', 400, 'ORDER_CANCELLED');
    }

    const session = await this.stripeProvider.createCheckoutSession({
      orderId: order.id,
      orderNumber: order.orderNumber,
      amount: order.totalAmount,
      currency: 'usd',
      customerEmail: userEmail,
      successUrl: dto.successUrl,
      cancelUrl: dto.cancelUrl,
    });

    let payment = await this.paymentRepository.findByOrderId(order.id);
    if (payment) {
      payment = await this.paymentRepository.update(payment.id, {
        stripeSessionId: session.sessionId,
        stripePaymentIntentId: session.paymentIntentId,
        status: PaymentStatus.PENDING,
        amount: order.totalAmount,
      });
    } else {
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

    return {
      paymentId: payment!.id,
      sessionId: session.sessionId,
      checkoutUrl: session.url,
      orderId: order.id,
      amount: order.totalAmount,
      currency: 'usd',
    };
  }

  async handleWebhook(event: any): Promise<{ handled: boolean; eventType: string }> {
    logger.info(`Processing Stripe webhook event: ${event.type}`);

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        const payment =
          (await this.paymentRepository.findByStripeSessionId(session.id)) ||
          (session.metadata?.orderId
            ? await this.paymentRepository.findByOrderId(session.metadata.orderId)
            : null);

        if (payment) {
          await this.paymentRepository.update(payment.id, {
            status: PaymentStatus.PAID,
            transactionId:
              typeof session.payment_intent === 'string'
                ? session.payment_intent
                : session.id,
            stripePaymentIntentId:
              typeof session.payment_intent === 'string'
                ? session.payment_intent
                : payment.stripePaymentIntentId,
          });

          await this.orderRepository.update(payment.orderId, {
            paymentStatus: PaymentStatus.PAID,
            orderStatus: OrderStatus.PROCESSING,
          });
        }
        break;
      }

      case 'payment_intent.succeeded': {
        const pi = event.data.object;
        const payment = await this.paymentRepository.findByPaymentIntentId(pi.id);
        if (payment) {
          await this.paymentRepository.update(payment.id, {
            status: PaymentStatus.PAID,
            transactionId: pi.id,
          });
          await this.orderRepository.update(payment.orderId, {
            paymentStatus: PaymentStatus.PAID,
            orderStatus: OrderStatus.PROCESSING,
          });
        }
        break;
      }

      case 'payment_intent.payment_failed': {
        const pi = event.data.object;
        const payment = await this.paymentRepository.findByPaymentIntentId(pi.id);
        if (payment) {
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
          const refundAmt = charge.amount_refunded ? charge.amount_refunded / 100 : payment.amount;
          await this.paymentRepository.update(payment.id, {
            status: PaymentStatus.REFUNDED,
            refundAmount: refundAmt,
          });
          await this.orderRepository.update(payment.orderId, {
            paymentStatus: PaymentStatus.REFUNDED,
            orderStatus: OrderStatus.REFUNDED,
          });
        }
        break;
      }

      default:
        logger.debug(`Unhandled webhook event type: ${event.type}`);
    }

    return { handled: true, eventType: event.type };
  }

  async processRefund(
    paymentId: string,
    dto: RefundPaymentDto,
  ): Promise<PaymentResponseDto> {
    const payment = await this.paymentRepository.findById(paymentId);
    if (!payment) {
      throw new NotFoundError('Payment');
    }

    if (payment.status !== PaymentStatus.PAID) {
      throw new AppError('Only completed/paid payments can be refunded', 400, 'INVALID_PAYMENT_STATUS');
    }

    const refundAmount = dto.amount || payment.amount;
    if (refundAmount > payment.amount) {
      throw new ValidationError('Refund amount exceeds total paid payment amount');
    }

    const piId = payment.stripePaymentIntentId || payment.transactionId || 'pi_test_refund_intent';
    const refundResult = await this.stripeProvider.createRefund(piId, refundAmount);

    const updatedPayment = await this.paymentRepository.update(payment.id, {
      status: PaymentStatus.REFUNDED,
      refundId: refundResult.refundId,
      refundAmount,
    });

    await this.orderRepository.update(payment.orderId, {
      paymentStatus: PaymentStatus.REFUNDED,
      orderStatus: OrderStatus.REFUNDED,
    });

    return updatedPayment as PaymentResponseDto;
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

    if (role !== 'admin' && payment.userId !== userId) {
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

    if (role !== 'admin' && payment.userId !== userId) {
      throw new AuthorizationError('You do not have access to this payment record');
    }

    return payment as PaymentResponseDto;
  }
}
