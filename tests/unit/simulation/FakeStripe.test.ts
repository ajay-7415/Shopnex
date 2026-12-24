import 'reflect-metadata';
import Stripe from 'stripe';
import { env } from '../../../src/config/env';
import { StripeProvider } from '../../../src/infrastructure/payment/StripeProvider';
import { FakeStripe, NetworkFate } from '../../simulation/FakeStripe';

/** The simulation is only as good as its Stripe, so the rules it copies are pinned here. */
describe('FakeStripe behind the real provider', () => {
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET;
  let fates: NetworkFate[];
  let stripe: FakeStripe;
  let provider: StripeProvider;

  const checkout = (previousSessionId?: string) =>
    provider.createCheckoutSession({
      orderId: 'order-1',
      orderNumber: 'ORD-1',
      amount: 25.5,
      previousSessionId,
    });
  const paidIntent = async () => {
    const { sessionId } = await checkout();
    stripe.pay(sessionId);
    return stripe.sessions.get(sessionId)!.payment_intent!;
  };

  beforeEach(() => {
    fates = [];
    stripe = new FakeStripe({ onRequest: async () => fates.shift() ?? 'ok' });
    const client = stripe.createClient();
    provider = new StripeProvider({ client: () => client });
    env.STRIPE_WEBHOOK_SECRET = 'whsec_fake';
  });

  afterEach(() => {
    env.STRIPE_WEBHOOK_SECRET = webhookSecret;
  });

  it('replays the first answer when a lost request is repeated', async () => {
    fates = ['lost'];
    await expect(checkout()).rejects.toBeInstanceOf(Stripe.errors.StripeConnectionError);
    const { sessionId } = await checkout();

    expect([...stripe.sessions.keys()]).toEqual([sessionId]);
    expect(stripe.sessions.get(sessionId)).toMatchObject({ amount_total: 2550, status: 'open' });
  });

  it('refuses a key that is reused with other parameters', async () => {
    const client = stripe.createClient();
    const refund = (amount: number) =>
      client.refunds.create({ payment_intent: 'pi_1', amount }, { idempotencyKey: 'key' });
    await paidIntent();
    const [intent] = [...stripe.charges.values()].map((charge) => charge.payment_intent);
    await client.refunds.create({ payment_intent: intent, amount: 1 }, { idempotencyKey: 'key' });

    await expect(refund(2)).rejects.toBeInstanceOf(Stripe.errors.StripeIdempotencyError);
  });

  it('knows the order of an event, also when nothing had to be paid', async () => {
    for (const [orderId, amount] of [
      ['free-1', 0],
      ['free-2', 0],
      ['paid', 10],
    ] as const) {
      const { sessionId } = await provider.createCheckoutSession({
        orderId,
        orderNumber: '1',
        amount,
      });
      stripe.pay(sessionId);
    }

    expect(stripe.events.map((event) => stripe.orderOf(event))).toEqual([
      'free-1',
      'free-2',
      'paid',
      'paid',
    ]);
  });

  it('changes nothing when the request never arrives or is rate limited', async () => {
    fates = ['unreachable', 'rate-limited'];
    await expect(checkout()).rejects.toBeInstanceOf(Stripe.errors.StripeConnectionError);
    await expect(checkout()).rejects.toBeInstanceOf(Stripe.errors.StripeRateLimitError);
    expect(stripe.sessions.size).toBe(0);
  });

  it('never takes money for an expired session, nor expires a paid one', async () => {
    const expired = await checkout();
    await provider.expireCheckoutSession(expired.sessionId);
    expect(stripe.pay(expired.sessionId)).toBe(false);

    const paid = await checkout(expired.sessionId);
    expect(paid.sessionId).not.toBe(expired.sessionId);
    expect(stripe.pay(paid.sessionId)).toBe(true);
    expect(stripe.pay(paid.sessionId)).toBe(false);
    await expect(provider.expireCheckoutSession(paid.sessionId)).rejects.toMatchObject({
      code: 'CHECKOUT_PENDING',
    });
    expect(stripe.charges.size).toBe(1);
  });

  it('refunds at most what was paid', async () => {
    const intent = await paidIntent();
    await expect(provider.createRefund(intent, 20)).resolves.toMatchObject({ totalRefunded: 20 });
    await expect(provider.createRefund(intent, 5.51)).rejects.toThrow('greater than');
    await expect(provider.createRefund(intent, 5.5)).resolves.toMatchObject({
      totalRefunded: 25.5,
    });
  });

  it('reports each payment through signed events', async () => {
    await paidIntent();
    const events = stripe.events.map(({ payload }) =>
      provider.constructWebhookEvent(
        Buffer.from(payload),
        stripe.createClient().webhooks.generateTestHeaderString({ payload, secret: 'whsec_fake' }),
      ),
    );
    expect(events.map(({ type }) => type)).toEqual([
      'payment_intent.succeeded',
      'checkout.session.completed',
    ]);
  });
});
