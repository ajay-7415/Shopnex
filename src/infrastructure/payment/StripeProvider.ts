import Stripe from 'stripe';
import { injectable } from 'tsyringe';
import { env } from '../../config/env';
import { frontendUrl } from '../../config/frontendUrl';
import { AppError } from '../../shared/errors';
import { logger } from '../../shared/logger/Logger';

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
  status: string;
  totalRefunded?: number;
}

@injectable()
export class StripeProvider {
  private stripe?: Stripe;

  private getClient(): Stripe {
    if (!env.STRIPE_SECRET_KEY) {
      throw new AppError('Stripe is not configured', 503, 'STRIPE_UNAVAILABLE');
    }
    this.stripe ??= new Stripe(env.STRIPE_SECRET_KEY, { timeout: 8000, maxNetworkRetries: 1 });
    return this.stripe;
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

    const session = await sessions.create(
      {
        payment_method_types: ['card'],
        mode: 'payment',
        customer_email: params.customerEmail,
        client_reference_id: params.orderId,
        metadata: {
          orderId: params.orderId,
          orderNumber: params.orderNumber,
        },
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
      },
      { idempotencyKey: `checkout:${params.orderId}:${params.previousSessionId ?? 'initial'}` },
    );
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

  async createRefund(
    paymentIntentId: string,
    amount?: number,
    idempotencyKey?: string,
  ): Promise<IRefundResult> {
    const refundData: Stripe.RefundCreateParams = {
      payment_intent: paymentIntentId,
    };

    if (amount && amount > 0) {
      refundData.amount = Math.round(amount * 100);
    }

    const stripe = this.getClient();
    const refund = await stripe.refunds.create(refundData, { idempotencyKey });
    const charge =
      typeof refund.charge === 'string'
        ? await stripe.charges.retrieve(refund.charge)
        : refund.charge;
    logger.info(`Stripe refund created: ${refund.id} for payment intent ${paymentIntentId}`);

    return {
      refundId: refund.id,
      status: refund.status ?? 'unknown',
      totalRefunded: charge ? charge.amount_refunded / 100 : undefined,
    };
  }
}
