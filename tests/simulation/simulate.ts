import timers from 'node:timers/promises';
import { OrderModel } from '../../src/infrastructure/database/models/OrderModel';
import { CouponModel } from '../../src/infrastructure/database/models/CouponModel';
import { ProductModel } from '../../src/infrastructure/database/models/ProductModel';
import { ReturnRequestModel } from '../../src/infrastructure/database/models/ReturnRequestModel';
import { Clock } from './Clock';
import { Customer } from './Customer';
import { FakeStripe, StripeEvent } from './FakeStripe';
import { FaultRates, Faults } from './Faults';
import { checkReconciliation, findReportedOrders } from './reconciliation';
import { Random } from './Random';
import { Run } from './Run';
import { Scheduler } from './Scheduler';
import { Customize, Shop } from './Shop';
import { Staff } from './Staff';
import {
  checkCommittedState,
  checkSettledState,
  Expectations,
  readStoredState,
  StoredState,
  Violation,
} from './invariants';

const DEFAULT_FAULTS: FaultRates = {
  crash: 0.004,
  transientError: 0.01,
  stripeUnreachable: 0.03,
  stripeAnswerLost: 0.05,
  stripeRateLimited: 0.02,
};
const CUSTOMERS = 8;
const STEPS_BETWEEN_CHECKS = 500;
const HOUR_MS = 60 * 60_000;

export interface SimulationOptions {
  seed: string;
  /** Orders to place before the shop closes. */
  orders: number;
  faults?: FaultRates;
  /** Makes requests for the same thing collide as often as possible. */
  isRushed?: boolean;
  customize?: Customize;
}

export interface SimulationReport {
  seed: string;
  /** The same seed always gives the same fingerprint. */
  fingerprint: string;
  orders: number;
  steps: number;
  charges: number;
  refunds: number;
  returns: number;
  lostWebhooks: number;
  /** Orders that reconciliation reported because of them. */
  reportedOrders: number;
  faults: Record<string, number>;
  violations: Violation[];
  /** For checking the checker itself. */
  evidence: { state: StoredState; stripe: FakeStripe; expected: Expectations };
}

/** Runs one shop from opening to closing, then checks every rule. */
export async function simulate(options: SimulationOptions): Promise<SimulationReport> {
  // The driver sleeps before it retries a transaction. Turns decide the order here, not time.
  const { setTimeout: sleep } = timers;
  timers.setTimeout = async (_ms, value) => value as never;
  const clock = new Clock();
  const restoreTime = clock.install();
  try {
    return await runShop(options, clock);
  } finally {
    restoreTime();
    timers.setTimeout = sleep;
  }
}

async function runShop(options: SimulationOptions, clock: Clock): Promise<SimulationReport> {
  const { seed, orders, isRushed = false } = options;
  const random = new Random(seed);
  const violations: Violation[] = [];
  // Each shop has its own pace: in some, requests often finish before the next one starts.
  const stickiness = isRushed ? 0 : random.next() * 0.9;
  const scheduler = new Scheduler(random, stickiness, async (step) => {
    clock.advance(1);
    if (step % STEPS_BETWEEN_CHECKS !== 0 || violations.length > 0) return;
    violations.push(...(await checkCommitted(shop)));
  });
  const faults = new Faults(options.faults ?? DEFAULT_FAULTS, random, scheduler);
  const stripe = new FakeStripe({
    onRequest: (call) => faults.stripeRequest(call),
    onResponse: (call) => faults.step(`answer to ${call}`),
    refundIsSlow: () => faults.isActive && random.chance(0.1),
  });
  const shop = new Shop(faults, random, stripe, options.customize);
  await shop.open(orders);

  const run: Run = {
    shop,
    faults,
    random,
    scheduler,
    doubleClicks: isRushed ? 1 : 0.3,
    openOrders: [],
    placedOrders: 0,
    submittedCarts: new Map(),
    lostEvents: [],
    staffRefunds: new Map(),
  };
  const staff = new Staff(run);
  let shopping = CUSTOMERS;
  const isOpen = () => shopping > 0;
  const customers = Array.from({ length: CUSTOMERS }, () => new Customer(run));
  const stopWatching = faults.watchTransactions();
  try {
    await scheduler.run({
      ...Object.fromEntries(
        customers.map((customer, index) => [
          `customer-${index}`,
          () => customer.shopUntil(orders).finally(() => shopping--),
        ]),
      ),
      'staff-0': () => staff.work(isOpen),
      'staff-1': () => staff.work(isOpen),
      'webhooks-0': () => deliverEvents(run, isOpen),
      'webhooks-1': () => deliverEvents(run, isOpen),
      'worker-0': () => runJobs(run, isOpen),
      'worker-1': () => runJobs(run, isOpen),
      expiry: () => expireOrders(run, isOpen),
    });
  } finally {
    stopWatching();
  }

  faults.isActive = false;
  await settle(run, staff);
  const expected: Expectations = {
    initialStock: shop.initialStock,
    staffRefunds: run.staffRefunds,
    submittedCarts: run.submittedCarts,
    reportedOrders: new Set(),
  };
  // Longer than reconciliation waits for a webhook that may still be on its way.
  clock.advance(HOUR_MS);
  const reconciliation = await checkReconciliation(shop, run.lostEvents, expected);
  violations.push(...reconciliation.violations);

  // Someone replays the lost webhooks from the Stripe dashboard, and nothing is left to report.
  stripe.events.push(...run.lostEvents);
  await settle(run, staff);
  clock.advance(HOUR_MS);
  const stillReported = await findReportedOrders(shop);
  const state = await readStoredState();
  violations.push(
    ...faults.surprises,
    ...shop.violations,
    ...checkSettledState(state, stripe, expected),
    ...[...stillReported].map((orderId) => ({
      rule: 'false-alarm',
      detail: `order ${orderId} is still reported after everything was settled`,
    })),
  );

  return {
    seed,
    fingerprint: scheduler.fingerprint(),
    orders: state.orders.length,
    steps: scheduler.stepCount,
    charges: stripe.charges.size,
    refunds: stripe.refunds.length,
    returns: state.returns.length,
    lostWebhooks: run.lostEvents.length,
    reportedOrders: reconciliation.reported,
    faults: faults.injected,
    violations,
    evidence: { state, stripe, expected },
  };
}

async function checkCommitted(shop: Shop): Promise<Violation[]> {
  const [products, coupons, orders, returns] = await Promise.all([
    ProductModel.find().lean(),
    CouponModel.find().lean(),
    OrderModel.find().lean(),
    ReturnRequestModel.find().lean(),
  ]);
  return checkCommittedState(
    { products, coupons, orders, returns } as unknown as StoredState,
    shop,
  );
}

/** Delivers events late, in any order, more than once, again after a failure, or never. */
async function deliverEvents(run: Run, isOpen: () => boolean): Promise<void> {
  const { shop, faults, random } = run;
  while (isOpen()) {
    await faults.step('look for events');
    const { events } = shop.stripe;
    if (events.length === 0 || random.chance(0.5)) continue;
    const event = random.pick(events);
    const isDuplicate = random.chance(0.1);
    if (!isDuplicate) events.splice(events.indexOf(event), 1);
    if (!isDuplicate && random.chance(0.08)) {
      run.lostEvents.push(event);
      continue;
    }
    const accepted = await deliver(run, event);
    if (!accepted && !isDuplicate) events.push(event);
  }
}

async function deliver({ shop, faults }: Run, event: StripeEvent): Promise<boolean> {
  const outcome = await faults.attempt(`webhook ${event.type}`, () => shop.deliver(event.payload));
  return outcome.status === 'done';
}

async function runJobs({ shop, faults, random }: Run, isOpen: () => boolean): Promise<void> {
  while (isOpen()) {
    await faults.step('look for jobs');
    if (random.chance(0.02)) shop.skipAhead();
    if (random.chance(0.5)) await faults.attempt('run jobs', () => shop.runDueJobs());
  }
}

async function expireOrders({ shop, faults, random }: Run, isOpen: () => boolean): Promise<void> {
  while (isOpen()) {
    await faults.step('expiry timer');
    if (random.chance(0.02)) await faults.attempt('expire orders', () => expireAll(shop));
  }
}

function expireAll(shop: Shop): Promise<number> {
  return shop.expiryService.cancelOrdersPlacedBefore(new Date(Date.now() + 60_000));
}

/** Lets everything that was delayed arrive, as it would within a few days. */
async function settle(run: Run, staff: Staff): Promise<void> {
  const { shop, faults } = run;
  const deliverAll = async () => {
    for (let round = 0; shop.stripe.events.length > 0 && round < 10; round++) {
      for (const event of shop.stripe.events.splice(0)) {
        if (!(await deliver(run, event))) shop.stripe.events.push(event);
      }
    }
  };
  await deliverAll();
  shop.stripe.finishRefunds();
  await staff.finish();
  await faults.attempt('expire orders', () => expireAll(shop));
  await deliverAll();
  do shop.skipAhead();
  while ((await shop.runDueJobs()) > 0);
}
