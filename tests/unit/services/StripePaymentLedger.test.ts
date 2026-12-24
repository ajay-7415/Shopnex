import 'reflect-metadata';
import timers from 'node:timers/promises';
import Stripe from 'stripe';
import { StripePaymentLedger } from '../../../src/infrastructure/payment/StripePaymentLedger';
import { StripeProvider } from '../../../src/infrastructure/payment/StripeProvider';
import { FakeStripe, NetworkFate } from '../../simulation/FakeStripe';

const MINUTE_MS = 60_000;

describe('StripePaymentLedger', () => {
  let fates: NetworkFate[];
  let now: Date;
  let stripe: FakeStripe;
  let client: Stripe;
  let ledger: StripePaymentLedger;
  let sleep: jest.SpyInstance;

  beforeEach(() => {
    fates = [];
    now = new Date('2026-01-10T12:00:00Z');
    stripe = new FakeStripe({ onRequest: async () => fates.shift() ?? 'ok', now: () => now });
    client = stripe.createClient();
    ledger = new StripePaymentLedger({ client: () => client });
    sleep = jest.spyOn(timers, 'setTimeout').mockResolvedValue(undefined);
  });

  const checkOut = async (orderId: string, amount = 50) => {
    const provider = new StripeProvider({ client: () => client });
    const { sessionId } = await provider.createCheckoutSession({
      orderId,
      orderNumber: orderId,
      amount,
    });
    return sessionId;
  };
  const list = async () => {
    const pages = [];
    const from = new Date(now.getTime() - MINUTE_MS);
    for await (const page of ledger.listCreatedBetween(from, new Date(now.getTime() + 1000))) {
      pages.push(page);
    }
    return pages;
  };

  it('reads every page without changing anything', async () => {
    for (let index = 0; index < 101; index++) await checkOut(`order-${index}`);
    const writes = stripe.writes.length;

    const pages = await list();
    expect(pages.map((page) => page.length)).toEqual([100, 1]);
    expect(new Set(pages.flat().map(({ orderId }) => orderId)).size).toBe(101);
    expect(stripe.writes).toHaveLength(writes);
  });

  it('reports what was paid and refunded, and when that last changed', async () => {
    const sessionId = await checkOut('order-1', 50);
    await expect(ledger.find(sessionId)).resolves.toMatchObject({ isPaid: false, changedAt: null });

    stripe.pay(sessionId);
    const paidAt = now;
    await expect(ledger.find(sessionId)).resolves.toMatchObject({
      isPaid: true,
      amount: 50,
      changedAt: paidAt,
    });

    now = new Date(now.getTime() + MINUTE_MS);
    const [charge] = stripe.charges.values();
    stripe.refundFromDashboard(charge.id, 1234);
    const refunded = { isPaid: true, amount: 50, refunded: 12.34 };
    await expect(ledger.find(sessionId)).resolves.toMatchObject({ ...refunded, changedAt: now });
    await expect(list()).resolves.toEqual([
      [{ sessionId, orderId: 'order-1', paymentIntentId: charge.payment_intent, ...refunded }],
    ]);
  });

  it('ignores checkouts that something else made in the same account', async () => {
    const { id } = await client.checkout.sessions.create({ mode: 'payment' });
    await expect(list()).resolves.toEqual([[]]);
    await expect(ledger.find(id)).resolves.toBeNull();
  });

  it('knows that a checkout does not exist', async () => {
    await expect(ledger.find('cs_test_unknown')).resolves.toBeNull();
  });

  it('slows down when Stripe asks for it', async () => {
    fates = ['rate-limited', 'rate-limited', 'rate-limited'];
    await expect(list()).resolves.toEqual([[]]);

    const waits = sleep.mock.calls.map(([ms]) => ms as number);
    expect(waits).toHaveLength(3);
    [2000, 4000, 8000].forEach((limit, index) => {
      expect(waits[index]).toBeGreaterThanOrEqual(limit / 2);
      expect(waits[index]).toBeLessThanOrEqual(limit);
    });
  });

  it('gives up when Stripe keeps refusing, and at once on other errors', async () => {
    fates = Array<NetworkFate>(6).fill('rate-limited');
    await expect(list()).rejects.toBeInstanceOf(Stripe.errors.StripeRateLimitError);
    expect(sleep).toHaveBeenCalledTimes(5);

    fates = ['unreachable'];
    await expect(list()).rejects.toBeInstanceOf(Stripe.errors.StripeConnectionError);
    expect(sleep).toHaveBeenCalledTimes(5);
  });

  it('stops when it is asked to', async () => {
    const stop = AbortSignal.abort();
    await expect(ledger.find('cs_test_1', stop)).rejects.toThrow('aborted');
  });
});
