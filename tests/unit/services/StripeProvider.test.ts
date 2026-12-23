import Stripe from 'stripe';
import { env } from '../../../src/config/env';
import { StripeProvider } from '../../../src/infrastructure/payment/StripeProvider';

describe('Stripe webhook verification', () => {
  const originalSecret = env.STRIPE_WEBHOOK_SECRET;
  const originalKey = env.STRIPE_SECRET_KEY;
  const webhookSecret = 'whsec_local_test_fixture';
  const stripe = new Stripe('sk_test_local_fixture');

  beforeEach(() => {
    env.STRIPE_SECRET_KEY = 'sk_test_local_fixture';
    env.STRIPE_WEBHOOK_SECRET = webhookSecret;
  });

  afterEach(() => {
    env.STRIPE_SECRET_KEY = originalKey;
    env.STRIPE_WEBHOOK_SECRET = originalSecret;
  });

  it('accepts a genuine Stripe signature for the original request bytes', () => {
    const payload = JSON.stringify({ id: 'evt_test', type: 'checkout.session.completed' });
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: webhookSecret });

    expect(
      new StripeProvider().constructWebhookEvent(Buffer.from(payload), signature),
    ).toMatchObject({
      id: 'evt_test',
      type: 'checkout.session.completed',
    });
  });

  it('sends shoppers back to the storefront after checkout', async () => {
    const originalUrl = env.FRONTEND_URL;
    env.FRONTEND_URL = 'https://shop.example.com';
    const provider = new StripeProvider();
    const create = jest.fn().mockResolvedValue({ id: 'cs_test', url: 'https://checkout' });
    jest
      .spyOn(provider as any, 'getClient')
      .mockReturnValue({ checkout: { sessions: { create } } });

    try {
      await provider.createCheckoutSession({ orderId: 'o1', orderNumber: 'ORD-1', amount: 5 });
    } finally {
      env.FRONTEND_URL = originalUrl;
    }

    expect(create.mock.calls[0][0]).toMatchObject({
      success_url:
        'https://shop.example.com/checkout/success?order_id=o1&session_id={CHECKOUT_SESSION_ID}',
      cancel_url: 'https://shop.example.com/checkout/cancel?order_id=o1',
    });
  });

  it('rejects a modified request body', () => {
    const payload = JSON.stringify({ id: 'evt_test', type: 'checkout.session.completed' });
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: webhookSecret });

    expect(() =>
      new StripeProvider().constructWebhookEvent(Buffer.from(payload + ' '), signature),
    ).toThrow('Invalid Stripe webhook signature');
  });
});
