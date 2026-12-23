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
  /** When the order was placed. No checkout of it can be older. */
  orderedAt?: Date;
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

/** Stripe removes keys after at least a day, so a lost session is hardly older. */
const IDEMPOTENCY_KEY_LIFETIME_MS = 25 * 60 * 60_000;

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
    try {
      const session = await sessions.create(request, {
        idempotencyKey: `checkout:${params.orderId}:${params.previousSessionId ?? 'initial'}`,
      });
      return this.checkoutResult(session);
    } catch (error) {
      if (!(error instanceof Stripe.errors.StripeIdempotencyError)) throw error;
      // An earlier request with this key did create a session, but its answer was lost, and
      // this one differs, for example in the return address of another device. A second
      // session could be paid as well, so continue with the first.
      const lostSessionId = await this.findNewestSession(params);
      if (!lostSessionId || lostSessionId === params.previousSessionId) throw error;
      return this.createCheckoutSession({ ...params, previousSessionId: lostSessionId });
    }
  }

  private async findNewestSession({
    orderId,
    orderedAt,
  }: ICreateCheckoutSessionParams): Promise<string | undefined> {
    const earliest = Math.max(orderedAt?.getTime() ?? 0, Date.now() - IDEMPOTENCY_KEY_LIFETIME_MS);
    const sessions = this.getClient().checkout.sessions.list({
      created: { gte: Math.floor(earliest / 1000) },
      limit: 100,
    });
    for await (const session of sessions) {
      if (session.client_reference_id === orderId) return session.id;
    }
    return undefined;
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
