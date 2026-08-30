import Stripe from 'stripe';
import { injectable } from 'tsyringe';
import { env } from '../../config/env';
import { logger } from '../../shared/logger/Logger';

export interface ICreateCheckoutSessionParams {
  orderId: string;
  orderNumber: string;
  amount: number;
  currency?: string;
  customerEmail?: string;
  successUrl?: string;
  cancelUrl?: string;
}

export interface ICheckoutSessionResult {
  sessionId: string;
  url: string;
  paymentIntentId?: string | null;
}

export interface IRefundResult {
  refundId: string;
  status: string;
}

@injectable()
export class StripeProvider {
  private stripe: Stripe;

  constructor() {
    this.stripe = new Stripe(env.STRIPE_SECRET_KEY || 'sk_test_mock_dummy_key_for_testing_0000', {
      apiVersion: '2025-02-24.acacia' as any,
    });
  }

  async createCheckoutSession(
    params: ICreateCheckoutSessionParams,
  ): Promise<ICheckoutSessionResult> {
    const successUrl =
      params.successUrl || `${env.APP_URL}/checkout/success?order_id=${params.orderId}&session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl =
      params.cancelUrl || `${env.APP_URL}/checkout/cancel?order_id=${params.orderId}`;
    const currency = (params.currency || 'usd').toLowerCase();
    const amountInCents = Math.round(params.amount * 100);

    const session = await this.stripe.checkout.sessions.create({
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
    });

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
    return this.stripe.webhooks.constructEvent(
      payload,
      signature,
      env.STRIPE_WEBHOOK_SECRET,
    );
  }

  async createRefund(
    paymentIntentId: string,
    amount?: number,
  ): Promise<IRefundResult> {
    const refundData: Stripe.RefundCreateParams = {
      payment_intent: paymentIntentId,
    };

    if (amount && amount > 0) {
      refundData.amount = Math.round(amount * 100);
    }

    const refund = await this.stripe.refunds.create(refundData);
    logger.info(`Stripe refund created: ${refund.id} for payment intent ${paymentIntentId}`);

    return {
      refundId: refund.id,
      status: refund.status || 'succeeded',
    };
  }
}
