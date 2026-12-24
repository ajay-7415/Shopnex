import { randomUUID } from 'node:crypto';
import { appendFileSync, rmSync } from 'node:fs';
import { Progress } from '../../simulation/Progress';

describe('Progress of a long simulation', () => {
  const runSeed = `test-${randomUUID()}`;
  const files = new Set<string>();
  const open = (shopSize = 10) => {
    const progress = Progress.open(runSeed, shopSize);
    files.add(progress.file);
    return progress;
  };
  const shop = (seed: string, violations: { rule: string; detail: string }[] = []) => ({
    seed,
    fingerprint: 'abc',
    orders: 10,
    steps: 100,
    charges: 6,
    refunds: 2,
    returns: 1,
    lostWebhooks: 1,
    reportedOrders: 1,
    faults: { crash: 3 },
    violations,
    durationMs: 5,
  });

  afterEach(() => {
    for (const file of files) rmSync(file, { force: true });
  });

  it('continues with the shops that have not run, and counts the others once', () => {
    const first = open();
    first.record(shop(first.nextSeed()));
    first.nextSeed();
    const third = first.nextSeed();
    first.record(shop(third, [{ rule: 'stock-negative', detail: '-1' }]));

    const second = open();
    expect(second.totals).toMatchObject({ shops: 2, orders: 20, brokenShops: 1 });
    expect(second.totals.faults).toEqual({ crash: 6 });
    expect([second.nextSeed(), second.nextSeed()]).toEqual([`${runSeed}/2`, `${runSeed}/4`]);
  });

  it('forgets a result that was cut off while it was written', () => {
    const first = open();
    first.record(shop(first.nextSeed()));
    appendFileSync(first.file, '{"seed":"cut');

    const second = open();
    second.record(shop(second.nextSeed()));
    expect(open().totals).toMatchObject({ shops: 2, orders: 20 });
  });

  it('keeps runs with another shop size apart', () => {
    const small = open();
    small.record(shop(small.nextSeed()));
    expect(open(20).totals.shops).toBe(0);
  });
});
