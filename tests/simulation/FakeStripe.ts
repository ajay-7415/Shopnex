import Stripe from 'stripe';

type Json = Record<string, unknown>;

interface Session {
  id: string;
  created: number;
  status: 'open' | 'complete' | 'expired';
  payment_status: 'unpaid' | 'paid' | 'no_payment_required';
  amount_total: number;
  currency: string;
  client_reference_id: string | null;
  metadata: Json;
  payment_intent: string | null;
}

export interface Charge {
  id: string;
  created: number;
  payment_intent: string;
  amount: number;
  amount_captured: number;
  amount_refunded: number;
  currency: string;
  metadata: Json;
}

export interface Refund {
  id: string;
  created: number;
  charge: string;
  payment_intent: string;
  amount: number;
  status: 'pending' | 'succeeded';
  metadata: Json;
}

export interface StripeEvent {
  id: string;
  type: string;
  payload: string;
}

interface WireError {
  status: number;
  type: string;
  code?: string;
  message: string;
}

/** What happens to one API call. `lost` applies it, but the caller never gets the answer. */
export type NetworkFate = 'ok' | 'unreachable' | 'rate-limited' | 'lost';

export interface FakeStripeOptions {
  /** Decides the fate of each call, and may throw to simulate a crash. */
  onRequest?: (call: string) => Promise<NetworkFate>;
  /** Runs once the answer arrives, and may throw to simulate a crash. */
  onResponse?: (call: string) => Promise<void>;
  /** Chance-like hook: true leaves a new refund pending until it is read again. */
  refundIsSlow?: () => boolean;
  now?: () => Date;
}

const invalid = (message: string, code?: string): WireError => ({
  status: 400,
  type: 'invalid_request_error',
  message,
  code,
});

/**
 * An in-memory Stripe behind the real SDK: requests arrive as HTTP and are parsed,
 * so `StripeProvider`, its error mapping and its signature checks all run for real.
 *
 * It keeps its own ledger, and copies the behaviour checkout relies on: an idempotency
 * key replays the first response and refuses other parameters, a completed session
 * cannot expire, an expired one cannot be paid, and refunds cannot exceed a charge.
 */
export class FakeStripe {
  readonly sessions = new Map<string, Session>();
  readonly charges = new Map<string, Charge>();
  readonly refunds: Refund[] = [];
  /** Calls that asked Stripe to change something, for proving that others do not. */
  readonly writes: string[] = [];
  /** Events waiting for delivery, oldest first. */
  events: StripeEvent[] = [];
  /** Turn off to prove that the simulation notices when keys stop working. */
  honoursIdempotencyKeys = true;

  private readonly replies = new Map<string, { request: string; body: Json }>();
  /** Only this metadata reaches the charge. Stripe does not copy the session's own. */
  private readonly intentMetadata = new Map<string, Json>();
  private lastId = 0;

  constructor(private readonly options: FakeStripeOptions = {}) {}

  createClient(): Stripe {
    return new Stripe('sk_test_simulation', {
      httpClient: Stripe.createFetchHttpClient((url, init = {}) => this.fetch(String(url), init)),
      // Leaves every lost answer to our own code instead of the SDK's retry.
      maxNetworkRetries: 0,
      timeout: 600_000,
      telemetry: false,
    });
  }

  // ─── What customers and staff do at Stripe itself ───────────────────────────

  /** Pays an open session. Returns false when Stripe no longer accepts the payment. */
  pay(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (session?.status !== 'open') return false;
    session.status = 'complete';
    if (session.amount_total === 0) {
      session.payment_status = 'no_payment_required';
    } else {
      session.payment_status = 'paid';
      session.payment_intent ??= this.id('pi');
      const charge: Charge = {
        id: this.id('ch'),
        created: this.now(),
        payment_intent: session.payment_intent,
        amount: session.amount_total,
        amount_captured: session.amount_total,
        amount_refunded: 0,
        currency: session.currency,
        metadata: this.intentMetadata.get(session.id) ?? {},
      };
      this.charges.set(charge.id, charge);
      this.emit('payment_intent.succeeded', {
        id: session.payment_intent,
        object: 'payment_intent',
      });
    }
    this.emit('checkout.session.completed', this.sessionJson(session));
    return true;
  }

  /** A card that is refused leaves the session open for another try. */
  decline(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (session?.status !== 'open' || session.amount_total === 0) return;
    session.payment_intent ??= this.id('pi');
    this.emit('payment_intent.payment_failed', {
      id: session.payment_intent,
      object: 'payment_intent',
    });
  }

  /** A refund that staff make in the Stripe dashboard instead of through the API. */
  refundFromDashboard(chargeId: string, amount: number): boolean {
    const charge = this.charges.get(chargeId);
    if (!charge || amount <= 0 || amount > charge.amount - charge.amount_refunded) return false;
    this.refund(charge, amount, {});
    return true;
  }

  /** The order that an event is about. */
  orderOf({ payload }: StripeEvent): string {
    const { object } = JSON.parse(payload).data as { object: Json };
    const intent = object.object === 'payment_intent' ? object.id : object.payment_intent;
    const session = [...this.sessions.values()].find(
      // A free order has no payment intent, so two missing ones say nothing.
      ({ id, payment_intent }) => id === object.id || (!!intent && payment_intent === intent),
    );
    return session?.client_reference_id ?? '';
  }

  /** Slow refunds go through in the end. */
  finishRefunds(): void {
    for (const refund of this.refunds) refund.status = 'succeeded';
  }

  /** Stripe keeps idempotency keys for a day. */
  forgetIdempotencyKeys(): void {
    this.replies.clear();
  }

  // ─── HTTP ───────────────────────────────────────────────────────────────────

  private async fetch(url: string, init: RequestInit): Promise<Response> {
    const { pathname, searchParams } = new URL(url);
    const path = pathname.replace(/^\/v1/, '');
    const call = `${init.method} ${path.replace(/\/(cs|ch|re|pi)_\w+/, '/:id')}`;
    const fate = (await this.options.onRequest?.(call)) ?? 'ok';
    if (fate === 'unreachable') throw this.networkError('Could not reach Stripe');
    if (fate === 'rate-limited') {
      return this.reply(429, {
        error: { type: 'invalid_request_error', code: 'rate_limit', message: 'Too many requests' },
      });
    }

    const params = init.method === 'GET' ? searchParams : new URLSearchParams(String(init.body));
    if (init.method !== 'GET') this.writes.push(call);
    const key = new Headers(init.headers).get('idempotency-key');
    const { status, body } = this.handle(`${init.method} ${path}`, params, key);
    if (fate === 'lost') throw this.networkError('The answer from Stripe was lost');
    await this.options.onResponse?.(call);
    return this.reply(status, body);
  }

  private handle(
    request: string,
    params: URLSearchParams,
    key: string | null,
  ): { status: number; body: Json } {
    try {
      if (!key || !this.honoursIdempotencyKeys) {
        return { status: 200, body: this.route(request, params) };
      }
      const fingerprint = `${request}?${params}`;
      const earlier = this.replies.get(key);
      if (earlier && earlier.request !== fingerprint) {
        const error: WireError = {
          status: 400,
          type: 'idempotency_error',
          message: 'Keys for idempotent requests can only be used with the same parameters',
        };
        throw error;
      }
      // Stripe replays the stored response, even if the object has changed since.
      const body = earlier?.body ?? structuredClone(this.route(request, params));
      this.replies.set(key, { request: fingerprint, body });
      return { status: 200, body };
    } catch (error) {
      if (error instanceof Error) throw error;
      const { status, ...details } = error as WireError;
      return { status, body: { error: details } };
    }
  }

  private route(request: string, params: URLSearchParams): Json {
    const [method, path] = request.split(' ');
    const [, resource, ...rest] = path.split('/');
    const id = resource === 'checkout' ? rest[1] : rest[0];
    if (resource === 'checkout') {
      if (method === 'POST' && !id) return this.createSession(params);
      if (method === 'GET' && !id) return this.listSessions(params);
      const session = this.sessions.get(id);
      if (!session)
        throw { ...invalid('No such checkout.session', 'resource_missing'), status: 404 };
      if (method === 'POST' && rest[2] === 'expire') {
        if (session.status !== 'open') throw invalid('Only open sessions can be expired');
        session.status = 'expired';
      }
      return this.sessionJson(session, params.getAll('expand[0]')[0]);
    }
    if (resource === 'refunds' && method === 'POST') return this.createRefund(params);
    if (resource === 'refunds' && method === 'GET') return this.listRefunds(params);
    if (resource === 'charges' && method === 'GET' && this.charges.has(id)) {
      return { object: 'charge', ...this.charges.get(id) };
    }
    throw new Error(`FakeStripe does not support ${request}`);
  }

  private createSession(params: URLSearchParams): Json {
    const session: Session = {
      id: this.id('cs_test'),
      created: this.now(),
      status: 'open',
      payment_status: 'unpaid',
      amount_total: Number(params.get('line_items[0][price_data][unit_amount]')),
      currency: params.get('line_items[0][price_data][currency]') ?? 'usd',
      client_reference_id: params.get('client_reference_id'),
      metadata: this.metadata(params, 'metadata'),
      payment_intent: null,
    };
    this.sessions.set(session.id, session);
    this.intentMetadata.set(session.id, this.metadata(params, 'payment_intent_data[metadata]'));
    return this.sessionJson(session);
  }

  private listSessions(params: URLSearchParams): Json {
    const from = Number(params.get('created[gte]') ?? 0);
    const to = Number(params.get('created[lt]') ?? Infinity);
    const matching = [...this.sessions.values()]
      .filter(({ created }) => created >= from && created < to)
      .reverse();
    const after = params.get('starting_after');
    const start = after ? matching.findIndex(({ id }) => id === after) + 1 : 0;
    const limit = Number(params.get('limit') ?? 10);
    return {
      object: 'list',
      has_more: start + limit < matching.length,
      data: matching
        .slice(start, start + limit)
        .map((session) => this.sessionJson(session, params.get('expand[0]')?.replace('data.', ''))),
    };
  }

  private createRefund(params: URLSearchParams): Json {
    const intent = params.get('payment_intent');
    const charge = [...this.charges.values()].find((found) => found.payment_intent === intent);
    if (!charge) throw invalid('This PaymentIntent has no successful charge to refund');
    const left = charge.amount - charge.amount_refunded;
    const amount = Number(params.get('amount') ?? left);
    if (left === 0)
      throw invalid('The charge has already been refunded', 'charge_already_refunded');
    if (amount > left) throw invalid('Refund amount is greater than the unrefunded amount');
    return this.refundJson(this.refund(charge, amount, this.metadata(params, 'metadata')));
  }

  private listRefunds(params: URLSearchParams): Json {
    const [intent, charge] = [params.get('payment_intent'), params.get('charge')];
    const matching = this.refunds
      .filter((refund) => refund.payment_intent === intent || refund.charge === charge)
      .reverse();
    const data = matching.slice(0, Number(params.get('limit') ?? 10));
    const reply = {
      object: 'list',
      has_more: data.length < matching.length,
      data: data.map((one) => this.refundJson(one)),
    };
    // Slow refunds settle in the background, so the next look finds them done.
    for (const refund of data) refund.status = 'succeeded';
    return reply;
  }

  private refund(charge: Charge, amount: number, metadata: Json): Refund {
    const refund: Refund = {
      id: this.id('re'),
      created: this.now(),
      charge: charge.id,
      payment_intent: charge.payment_intent,
      amount,
      status: this.options.refundIsSlow?.() ? 'pending' : 'succeeded',
      metadata,
    };
    this.refunds.push(refund);
    charge.amount_refunded += amount;
    this.emit('charge.refunded', { object: 'charge', ...charge });
    return refund;
  }

  private sessionJson(session: Session, expand?: string): Json {
    const charge = [...this.charges.values()].find(
      (found) => found.payment_intent === session.payment_intent,
    );
    return {
      object: 'checkout.session',
      ...session,
      url: session.status === 'open' ? `https://checkout.stripe.test/${session.id}` : null,
      ...(expand === 'payment_intent.latest_charge' && session.payment_intent
        ? {
            payment_intent: {
              id: session.payment_intent,
              object: 'payment_intent',
              latest_charge: charge ? { object: 'charge', ...charge } : null,
            },
          }
        : {}),
    };
  }

  private refundJson(refund: Refund): Json {
    return { object: 'refund', ...refund };
  }

  private metadata(params: URLSearchParams, prefix: string): Json {
    return Object.fromEntries(
      [...params].flatMap(([name, value]) => {
        const match = name.startsWith(`${prefix}[`) ? name.slice(prefix.length + 1, -1) : undefined;
        return match ? [[match, value]] : [];
      }),
    );
  }

  private emit(type: string, object: Json): void {
    const id = this.id('evt');
    const payload = JSON.stringify({ id, object: 'event', type, data: { object } });
    this.events.push({ id, type, payload });
  }

  private reply(status: number, body: Json): Response {
    return new Response(JSON.stringify(body), { status });
  }

  private networkError(message: string): Error {
    return Object.assign(new Error(message), { code: 'ETIMEDOUT' });
  }

  private id(prefix: string): string {
    this.lastId++;
    return `${prefix}_${String(this.lastId).padStart(6, '0')}`;
  }

  private now(): number {
    return Math.floor((this.options.now?.() ?? new Date()).getTime() / 1000);
  }
}
