import { createHash } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import type { ShopResult } from './worker';

const ROOT = path.resolve(__dirname, '../..');
const DIRECTORY = path.join(ROOT, 'node_modules/.cache/checkout-simulation');

interface Totals {
  shops: number;
  orders: number;
  charges: number;
  refunds: number;
  returns: number;
  lostWebhooks: number;
  reportedOrders: number;
  brokenShops: number;
  faults: Record<string, number>;
}

/**
 * The finished shops of a long run, one line each. Totals are always counted from these
 * lines, so they include exactly what ran, however often the run was interrupted.
 */
export class Progress {
  readonly totals: Totals = {
    shops: 0,
    orders: 0,
    charges: 0,
    refunds: 0,
    returns: 0,
    lostWebhooks: 0,
    reportedOrders: 0,
    brokenShops: 0,
    faults: {},
  };
  private readonly finished = new Set<string>();
  private lastIndex = 0;

  private constructor(
    private readonly runSeed: string,
    readonly file: string,
  ) {
    if (!existsSync(file)) return;
    const written = readFileSync(file, 'utf8');
    // A line cut off by a crash has no line break. Remove it, and its shop runs again.
    const complete = written.slice(0, written.lastIndexOf('\n') + 1);
    if (complete !== written) writeFileSync(file, complete);
    for (const line of complete.split('\n').slice(0, -1)) {
      this.count(JSON.parse(line) as ShopResult);
    }
  }

  /** Results of other code or another shop size are a different run and are not mixed in. */
  static open(runSeed: string, shopSize: number): Progress {
    mkdirSync(DIRECTORY, { recursive: true });
    const run = createHash('sha256').update(`${runSeed}\n${shopSize}\n${hashCode()}`);
    return new Progress(runSeed, path.join(DIRECTORY, `${run.digest('hex').slice(0, 16)}.jsonl`));
  }

  nextSeed(): string {
    let seed: string;
    do seed = `${this.runSeed}/${++this.lastIndex}`;
    while (this.finished.has(seed));
    return seed;
  }

  record(result: ShopResult): void {
    appendFileSync(this.file, `${JSON.stringify(result)}\n`);
    this.count(result);
  }

  describe(): string {
    const { shops, orders, charges, refunds, returns, brokenShops } = this.totals;
    return `${orders} orders in ${shops} shops, ${charges} payments, ${refunds} refunds, ${returns} returns: ${brokenShops} shops broke a rule`;
  }

  describeFaults(): string {
    const faults = Object.entries(this.totals.faults).map(([name, count]) => `${name} ${count}`);
    const { lostWebhooks, reportedOrders } = this.totals;
    return `Injected faults: ${faults.join(', ')}\n${lostWebhooks} webhooks never arrived, and reconciliation reported ${reportedOrders} orders because of them`;
  }

  private count(result: ShopResult): void {
    this.finished.add(result.seed);
    this.totals.shops++;
    this.totals.orders += result.orders;
    this.totals.charges += result.charges;
    this.totals.refunds += result.refunds;
    this.totals.returns += result.returns;
    this.totals.lostWebhooks += result.lostWebhooks;
    this.totals.reportedOrders += result.reportedOrders;
    if (result.violations.length > 0) this.totals.brokenShops++;
    for (const [name, count] of Object.entries(result.faults)) {
      this.totals.faults[name] = (this.totals.faults[name] ?? 0) + count;
    }
  }
}

function hashCode(): string {
  const hash = createHash('sha256');
  for (const folder of ['src', 'tests/simulation']) {
    const files = readdirSync(path.join(ROOT, folder), { recursive: true, encoding: 'utf8' });
    for (const file of files.filter((name) => name.endsWith('.ts')).sort()) {
      hash.update(file).update(readFileSync(path.join(ROOT, folder, file)));
    }
  }
  return hash.digest('hex');
}
