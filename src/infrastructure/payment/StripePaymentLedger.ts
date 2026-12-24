import { setTimeout as sleep } from 'node:timers/promises';
import Stripe from 'stripe';
import { inject, injectable } from 'tsyringe';
import { IPaymentLedger, LedgerPaymentDetails } from '../../application/interfaces/IPaymentLedger';
import { LedgerPayment } from '../../domain/services/paymentReconciliation';
import { StripeConnection } from './StripeConnection';

const PAGE_SIZE = 100;
const MAX_TRIES = 6;
const MAX_WAIT_MS = 30_000;
const CHARGE = 'payment_intent.latest_charge';

const seconds = (date: Date) => Math.floor(date.getTime() / 1000);

/**
 * Reads checkouts from Stripe, one request at a time and slower when Stripe asks for it,
 * so that a long comparison leaves the rate limit to customers who are paying.
 */
@injectable()
export class StripePaymentLedger implements IPaymentLedger {
  constructor(
    @inject(StripeConnection) private readonly connection: Pick<StripeConnection, 'client'>,
  ) {}

  async *listCreatedBetween(
    from: Date,
    to: Date,
    signal?: AbortSignal,
  ): AsyncIterable<LedgerPayment[]> {
    let after: string | undefined;
    for (;;) {
      const page = await this.withBackoff(
        (sessions) =>
          sessions.list({
            created: { gte: seconds(from), lt: seconds(to) },
            limit: PAGE_SIZE,
            expand: [`data.${CHARGE}`],
            ...(after ? { starting_after: after } : {}),
          }),
        signal,
      );
      yield page.data.flatMap((session) => this.toLedgerPayment(session) ?? []);
      if (!page.has_more) return;
      after = page.data[page.data.length - 1].id;
    }
  }

  async find(sessionId: string, signal?: AbortSignal): Promise<LedgerPaymentDetails | null> {
    try {
      const session = await this.withBackoff(
        (sessions) => sessions.retrieve(sessionId, { expand: [CHARGE] }),
        signal,
      );
      const payment = this.toLedgerPayment(session);
      return payment && { ...payment, changedAt: await this.findLastChange(session, signal) };
    } catch (error) {
      const isMissing =
        error instanceof Stripe.errors.StripeInvalidRequestError &&
        error.code === 'resource_missing';
      if (isMissing) return null;
      throw error;
    }
  }

  private async findLastChange(
    session: Stripe.Checkout.Session,
    signal?: AbortSignal,
  ): Promise<Date | null> {
    if (session.payment_status === 'unpaid') return null;
    const charge = this.charge(session);
    if (!charge?.amount_refunded) return new Date((charge?.created ?? session.created) * 1000);
    // Newest first.
    const refunds = await this.withBackoff(
      () => this.connection.client().refunds.list({ charge: charge.id, limit: 1 }),
      signal,
    );
    return new Date((refunds.data[0]?.created ?? charge.created) * 1000);
  }

  /** Returns nothing for checkouts that something else made in the same Stripe account. */
  private toLedgerPayment(session: Stripe.Checkout.Session): LedgerPayment | null {
    const orderId = session.metadata?.orderId;
    if (!orderId) return null;
    const { payment_intent: intent } = session;
    return {
      sessionId: session.id,
      orderId,
      paymentIntentId: typeof intent === 'string' ? intent : (intent?.id ?? null),
      isPaid: session.payment_status !== 'unpaid',
      amount: (session.amount_total ?? 0) / 100,
      refunded: (this.charge(session)?.amount_refunded ?? 0) / 100,
    };
  }

  private charge({ payment_intent: intent }: Stripe.Checkout.Session): Stripe.Charge | null {
    const charge = typeof intent === 'string' ? null : intent?.latest_charge;
    return typeof charge === 'string' ? null : (charge ?? null);
  }

  /** The SDK does not repeat a request that Stripe refused for coming too fast. */
  private async withBackoff<T>(
    request: (sessions: Stripe['checkout']['sessions']) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    for (let tries = 1; ; tries++) {
      signal?.throwIfAborted();
      try {
        return await request(this.connection.client().checkout.sessions);
      } catch (error) {
        if (!(error instanceof Stripe.errors.StripeRateLimitError) || tries === MAX_TRIES) {
          throw error;
        }
        // Random, so that several clients do not all come back at the same moment.
        const limit = Math.min(MAX_WAIT_MS, 1000 * 2 ** tries);
        await sleep(limit / 2 + (Math.random() * limit) / 2, undefined, { signal });
      }
    }
  }
}
