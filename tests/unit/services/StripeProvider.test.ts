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

  it('rejects a modified request body', () => {
    const payload = JSON.stringify({ id: 'evt_test', type: 'checkout.session.completed' });
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: webhookSecret });

    expect(() =>
      new StripeProvider().constructWebhookEvent(Buffer.from(payload + ' '), signature),
    ).toThrow('Invalid Stripe webhook signature');
  });
});
