import { StripeEvent } from './FakeStripe';
import { checkSettledState, Expectations, readStoredState, Violation } from './invariants';
import { Shop } from './Shop';

const DAY_MS = 24 * 60 * 60_000;

/** Runs the comparison with Stripe and returns the orders it reports. */
export async function findReportedOrders(shop: Shop): Promise<Set<string>> {
  const now = Date.now();
  await shop.reconciliation.runForPeriod({ from: new Date(now - DAY_MS), to: new Date(now) });
  const reported = new Set<string>();
  for (let page = 1; ; page++) {
    const { mismatches } = await shop.reconciliation.getReport({ isOpen: true, page, limit: 100 });
    for (const { orderId } of mismatches) reported.add(orderId);
    if (mismatches.length < 100) return reported;
  }
}

/**
 * Some webhooks never arrived. Everything that is wrong because of them must be reported,
 * nothing else may be, and Stripe must not be asked to change anything.
 */
export async function checkReconciliation(
  shop: Shop,
  lostEvents: readonly StripeEvent[],
  expected: Expectations,
): Promise<{ reported: number; violations: Violation[] }> {
  const writes = shop.stripe.writes.length;
  const reportedOrders = await findReportedOrders(shop);

  const affected = new Set(lostEvents.map((event) => shop.stripe.orderOf(event)));
  const falseAlarms = [...reportedOrders].filter((orderId) => !affected.has(orderId));
  const violations = [
    ...checkSettledState(await readStoredState(), shop.stripe, { ...expected, reportedOrders }),
    ...falseAlarms.map((orderId) => ({ rule: 'false-alarm', detail: `order ${orderId}` })),
    ...shop.stripe.writes
      .slice(writes)
      .map((call) => ({ rule: 'reconciliation-changed-stripe', detail: call })),
  ];
  return { reported: reportedOrders.size, violations };
}
