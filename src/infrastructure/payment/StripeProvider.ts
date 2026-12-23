import { createHash } from 'node:crypto';
import Stripe from 'stripe';
import { inject, injectable } from 'tsyringe';
import { env } from '../../config/env';
import { frontendUrl } from '../../config/frontendUrl';
import { AppError } from '../../shared/errors';
import { logger } from '../../shared/logger/Logger';
import { StripeConnection } from './StripeConnection';

export interface ICreateCheckoutSessionParams {
  orderId: string;
  orderNumber: string;
  amount: number;
  currency?: string;
  customerEmail?: string;
  successUrl?: string;
  cancelUrl?: string;
  previousSessionId?: string | null;
}

export interface ICheckoutSessionResult {
  sessionId: string;
  url: string;
  paymentIntentId?: string | null;
}

export interface IRefundResult {
  refundId: string;
  amount: number;
  status: string;
  totalRefunded?: number;
}

@injectable()
export class StripeProvider {
  constructor(
    @inject(StripeConnection)
    private readonly connection: Pick<StripeConnection, 'client'> = new StripeConnection(),
  ) {}

  private getClient(): Stripe {
    return this.connection.client();
  }

  async createCheckoutSession(
    params: ICreateCheckoutSessionParams,
  ): Promise<ICheckoutSessionResult> {
    const sessions = this.getClient().checkout.sessions;
    if (params.previousSessionId) {
      const previous = await sessions.retrieve(params.previousSessionId);
      if (previous.status === 'open' && previous.url) {
        return this.checkoutResult(previous);
      }
      if (previous.status !== 'expired') {
        throw new AppError('Checkout is awaiting payment confirmation', 409, 'CHECKOUT_PENDING');
      }
    }

    const successUrl =
      params.successUrl ||
      frontendUrl(`/checkout/success?order_id=${params.orderId}&session_id={CHECKOUT_SESSION_ID}`);
    const cancelUrl =
      params.cancelUrl || frontendUrl(`/checkout/cancel?order_id=${params.orderId}`);
    const currency = (params.currency || 'usd').toLowerCase();
    const amountInCents = Math.round(params.amount * 100);

    const metadata = { orderId: params.orderId, orderNumber: params.orderNumber };

    const request: Stripe.Checkout.SessionCreateParams = {
      payment_method_types: ['card'],
      mode: 'payment',
      customer_email: params.customerEmail,
      client_reference_id: params.orderId,
      metadata,
      // Stripe copies this to the charge, which tells our refunds from anyone else's.
      payment_intent_data: { metadata },
      line_items: [
        {
          price_data: {
            currency,
            product_data: {
              name: `Order #${params.orderNumber}`,
              description: `Payment for Order #${params.orderNumber}`,
            },
            unit_amount: amountInCents,
          },
          quantity: 1,
        },
      ],
      success_url: successUrl,
      cancel_url: cancelUrl,
    };
    // Stripe refuses a key that comes back with other parameters. A customer who retries from
    // another device has other return addresses, so they get their own session. Nobody ever
    // saw the page of the session whose answer was lost, so it cannot be paid as well.
    const fingerprint = createHash('sha256').update(JSON.stringify(request)).digest('hex');
    const session = await sessions.create(request, {
      idempotencyKey: `checkout:${params.orderId}:${params.previousSessionId ?? 'initial'}:${fingerprint.slice(0, 16)}`,
    });
    return this.checkoutResult(session);
  }

  async expireCheckoutSession(sessionId: string): Promise<void> {
    const sessions = this.getClient().checkout.sessions;
    let session = await sessions.retrieve(sessionId);
    if (session.status === 'open') {
      try {
        session = await sessions.expire(sessionId);
      } catch (error) {
        session = await sessions.retrieve(sessionId);
        if (session.status === 'open') throw error;
      }
    }
    if (session.status !== 'expired') {
      throw new AppError(
        'Checkout has completed or is awaiting confirmation',
        409,
        'CHECKOUT_PENDING',
      );
    }
  }

  private checkoutResult(session: Stripe.Checkout.Session): ICheckoutSessionResult {
    return {
      sessionId: session.id,
      url: session.url || '',
      paymentIntentId:
        typeof session.payment_intent === 'string'
          ? session.payment_intent
          : session.payment_intent?.id || null,
    };
  }

  constructWebhookEvent(payload: string | Buffer, signature: string): Stripe.Event {
    if (!env.STRIPE_WEBHOOK_SECRET) {
      throw new AppError('Stripe webhooks are not configured', 503, 'STRIPE_UNAVAILABLE');
    }
    const stripe = this.getClient();
    try {
      return stripe.webhooks.constructEvent(payload, signature, env.STRIPE_WEBHOOK_SECRET);
    } catch (error) {
      if (error instanceof Stripe.errors.StripeSignatureVerificationError) {
        throw new AppError('Invalid Stripe webhook signature', 400, 'INVALID_STRIPE_SIGNATURE');
      }
      throw error;
    }
  }

  /**
   * Finds the refund that an earlier request with the same key created. Stripe forgets
   * idempotency keys after a day and replays the old status until then, but the refund
   * itself keeps its key and shows its current status.
   */
  async findRefund(paymentIntentId: string, idempotencyKey: string): Promise<IRefundResult | null> {
    const refunds = this.getClient().refunds.list({ payment_intent: paymentIntentId, limit: 100 });
    for await (const refund of refunds) {
      if (refund.metadata?.idempotencyKey === idempotencyKey) return this.refundResult(refund);
    }
    return null;
  }

  async createRefund(
    paymentIntentId: string,
    amount?: number,
    idempotencyKey?: string,
  ): Promise<IRefundResult> {
    const refundData: Stripe.RefundCreateParams = {
      payment_intent: paymentIntentId,
      ...(idempotencyKey ? { metadata: { idempotencyKey } } : {}),
    };

    if (amount && amount > 0) {
      refundData.amount = Math.round(amount * 100);
    }

    const refund = await this.getClient().refunds.create(refundData, { idempotencyKey });
    logger.info(`Stripe refund created: ${refund.id} for payment intent ${paymentIntentId}`);
    return this.refundResult(refund);
  }

  private async refundResult(refund: Stripe.Refund): Promise<IRefundResult> {
    const charge =
      typeof refund.charge === 'string'
        ? await this.getClient().charges.retrieve(refund.charge)
        : refund.charge;
    return {
      refundId: refund.id,
      amount: refund.amount / 100,
      status: refund.status ?? 'unknown',
      totalRefunded: charge ? charge.amount_refunded / 100 : undefined,
    };
  }
}
