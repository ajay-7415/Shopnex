import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import mongoose from 'mongoose';
import { OrderStatus } from '../../src/domain/enums/OrderStatus';
import { PaymentMethod } from '../../src/domain/enums/PaymentMethod';
import { PaymentStatus } from '../../src/domain/enums/PaymentStatus';
import { ReturnStatus } from '../../src/domain/entities/ReturnRequest';
import { checkSettledState } from '../simulation/invariants';
import { sabotages } from '../simulation/sabotage';
import { simulate, SimulationReport } from '../simulation/simulate';

// These need transactions, so the server must be a replica set.
const mongoUri = process.env.SHOPNEX_TEST_MONGODB_URI;
const describeWithReplicaSet = mongoUri?.includes('replicaSet=') ? describe : describe.skip;

/** Fixed, so that CI fails only when the code changes. The long run explores new seeds. */
const SEEDS = ['ci-1', 'ci-2', 'ci-3'];
const ORDERS = 40;

type Evidence = SimulationReport['evidence'];

/** Thrown when a shop happens to have nothing that a corruption could change. */
class NothingToCorrupt extends Error {}

function first<T>(items: Iterable<T>): T {
  for (const item of items) return item;
  throw new NothingToCorrupt();
}

/** Replaces the first element that fits by a changed copy. */
function change<T>(list: T[], fits: (item: T) => boolean, changes: Partial<T>): void {
  const index = list.findIndex(fits);
  if (index < 0) throw new NothingToCorrupt();
  list[index] = { ...list[index], ...changes };
}

const isKeptCardOrder = (order: Evidence['state']['orders'][number]) =>
  order.paymentStatus === PaymentStatus.PAID &&
  order.paymentMethod === PaymentMethod.STRIPE &&
  order.orderStatus !== OrderStatus.CANCELLED &&
  order.totalAmount > 0;

/** One corruption for every rule. Each must be noticed. */
const corruptions: Record<string, (evidence: Evidence) => void> = {
  'stock-negative': ({ state }) =>
    change(state.products, ({ variants }) => variants.length === 0, { stock: -1 }),
  'stock-not-conserved': ({ state }) =>
    change(state.products, ({ variants }) => variants.length === 0, { stock: 1000 }),
  'coupon-count': ({ state }) =>
    change(state.coupons, ({ code }) => code === 'SAVE10', { usedCount: 999 }),
  'coupon-limit': ({ state }) =>
    change(state.coupons, ({ code }) => code === 'SAVE10', { usageLimit: 0.5 }),
  'charged-twice': ({ stripe }) => {
    const charge = first(stripe.charges.values());
    stripe.charges.set('ch_again', { ...charge, id: 'ch_again' });
  },
  'wrong-amount': ({ stripe }) => {
    const charge = first(stripe.charges.values());
    stripe.charges.set(charge.id, { ...charge, amount: charge.amount + 1 });
  },
  'payment-unaccounted': ({ state }) =>
    change(state.orders, isKeptCardOrder, { orderStatus: OrderStatus.CANCELLED }),
  'paid-without-charge': ({ state, stripe }) => {
    const paid = first(state.orders.filter(isKeptCardOrder));
    for (const [id, session] of stripe.sessions) {
      if (session.client_reference_id === String(paid._id)) stripe.sessions.delete(id);
    }
  },
  'refund-exceeds-payment': ({ stripe }) => {
    stripe.refunds.push({ ...first(stripe.refunds), id: 're_more', amount: 10_000_000 });
  },
  'refund-not-as-requested': ({ stripe }) => {
    stripe.refunds.push({ ...first(stripe.refunds), id: 're_again' });
  },
  'refund-not-recorded': ({ state }) =>
    change(state.payments, ({ refundAmount }) => !!refundAmount, { refundAmount: 0 }),
  'status-mismatch': ({ state }) =>
    change(state.orders, isKeptCardOrder, { orderStatus: OrderStatus.PENDING }),
  'returned-too-many': ({ state }) => {
    const accepted = first(state.returns.filter(({ status }) => status === ReturnStatus.REFUNDED));
    state.returns.push(accepted, accepted);
  },
  'email-missing': ({ state }) => void state.jobs.pop(),
  'email-without-cause': ({ state }) =>
    change(state.jobs, () => true, { dedupeKey: 'order-status:unknown:SHIPPED' }),
  'email-queued-twice': ({ state }) => void state.jobs.push(state.jobs[0]),
  'cart-ordered-wrongly': ({ expected }) => {
    const [customer, carts] = first(expected.submittedCarts);
    expected.submittedCarts = new Map([[customer, carts + 1]]);
  },
};

/** Lets a test change the evidence without touching the original. */
function copy({ state, stripe, expected }: Evidence): Evidence {
  return {
    state: Object.fromEntries(
      Object.entries(state).map(([name, documents]) => [name, [...documents]]),
    ) as unknown as Evidence['state'],
    stripe: Object.assign(Object.create(stripe), {
      sessions: new Map(stripe.sessions),
      charges: new Map(stripe.charges),
      refunds: [...stripe.refunds],
    }),
    expected: { ...expected },
  };
}

describeWithReplicaSet('Checkout under failures', () => {
  let reports: SimulationReport[];

  beforeAll(async () => {
    mongoose.set('transactionAsyncLocalStorage', true);
    await mongoose.connect(mongoUri!, {
      dbName: `shopnex_simulation_test_${randomUUID().replace(/-/g, '')}`,
      serverSelectionTimeoutMS: 5_000,
      // Supply the OS module directly so Jest's VM can build MongoDB handshake metadata.
      runtimeAdapters: { os },
    });
    // An index build blocks writes made while a transaction is open, so finish them all first.
    await Promise.all(Object.values(mongoose.connection.models).map((model) => model.init()));
    reports = [];
    for (const seed of SEEDS) reports.push(await simulate({ seed, orders: ORDERS }));
  }, 300_000);

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  it.each(SEEDS)('keeps every rule in the shop with seed %s', (seed) => {
    const report = reports[SEEDS.indexOf(seed)];
    expect(report.violations).toEqual([]);
    // A shop where little happened would prove little.
    expect(report.orders).toBeGreaterThan(ORDERS / 2);
    expect(report.charges).toBeGreaterThan(0);
  });

  it('meets every kind of fault', () => {
    const kinds = new Set(reports.flatMap(({ faults }) => Object.keys(faults)));
    expect([...kinds].sort()).toEqual([
      'crash',
      'stripeAnswerLost',
      'stripeRateLimited',
      'stripeUnreachable',
      'transientError',
    ]);
    expect(reports.reduce((sum, { reportedOrders }) => sum + reportedOrders, 0)).toBeGreaterThan(0);
  });

  it('replays a seed exactly', async () => {
    const replay = await simulate({ seed: SEEDS[0], orders: ORDERS });
    expect(replay.fingerprint).toBe(reports[0].fingerprint);
  });

  it.each(Object.keys(corruptions))('would notice corrupted data: %s', (rule) => {
    for (const { evidence } of reports) {
      const corrupted = copy(evidence);
      try {
        corruptions[rule](corrupted);
      } catch (error) {
        if (error instanceof NothingToCorrupt) continue;
        throw error;
      }
      const broken = checkSettledState(corrupted.state, corrupted.stripe, corrupted.expected);
      expect(broken.map((violation) => violation.rule)).toContain(rule);
      return;
    }
    throw new Error('No simulated shop has anything to corrupt here');
  });

  // A gap shows only when two requests meet at the wrong moment, so a few shops may miss it.
  it.each(Object.entries(sabotages))(
    'would notice the loss of %s',
    async (_name, { remove, breaks }) => {
      const broken = new Set<string>();
      for (let shop = 1; shop <= 8 && !broken.has(breaks); shop++) {
        const seed = `sabotage-${shop}`;
        const report = await simulate({ seed, orders: 15, isRushed: true, customize: remove });
        for (const { rule } of report.violations) broken.add(rule);
      }
      expect([...broken]).toContain(breaks);
    },
    240_000,
  );
});
