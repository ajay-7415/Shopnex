import { fork } from 'node:child_process';
import { parseArgs } from 'node:util';
import path from 'node:path';
import { Progress } from './Progress';
import type { ShopRequest, ShopResult } from './worker';

const USAGE = `Runs many simulated shops and checks each one. Continues where the last run with the same seed stopped.

  npm run simulate:checkout -- [options]

  --orders <n>        orders to place in total (default 100000)
  --seed <text>       names the run and decides everything in it (default "shopnex")
  --shop-size <n>     orders per shop (default 100)
  --workers <n>       shops to run side by side (default 2)
  --max-minutes <n>   stop after this time and continue later
  --replay <seed>     run one shop again, using the seed printed with a problem

Needs SHOPNEX_TEST_MONGODB_URI, a local MongoDB replica set.`;

function wholeNumber(name: string, value: string): number {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) throw new Error(`--${name} must be 1 or more`);
  return number;
}

function startWorker(uri: string) {
  const child = fork(path.join(__dirname, 'worker.ts'), [uri], {
    // The settings of the app do not matter here, but it refuses to start without a secret.
    env: { ...process.env, JWT_SECRET: 'simulation-only'.repeat(3), LOG_LEVEL: 'fatal' },
  });
  const answer = <T>() =>
    new Promise<T>((resolve, reject) => {
      const onExit = (code: number | null) => reject(new Error(`A worker ended with ${code}`));
      child.once('exit', onExit);
      child.once('message', (message) => {
        child.off('exit', onExit);
        resolve(message as T);
      });
    });
  const ready = answer<'ready'>();
  return {
    async run(request: ShopRequest): Promise<ShopResult> {
      await ready;
      const result = answer<ShopResult>();
      child.send(request);
      return result;
    },
    stop: () => child.disconnect(),
  };
}

function describeProblems({ seed, violations }: ShopResult, shopSize: number): string {
  const lines = violations.map(({ rule, detail }) => `  ${rule}: ${detail}`);
  return [
    `Shop ${seed} broke ${violations.length} rules:`,
    ...lines,
    `  Again: npm run simulate:checkout -- --shop-size ${shopSize} --replay "${seed}"`,
  ].join('\n');
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      orders: { type: 'string', default: '100000' },
      seed: { type: 'string', default: 'shopnex' },
      'shop-size': { type: 'string', default: '100' },
      workers: { type: 'string', default: '2' },
      'max-minutes': { type: 'string' },
      replay: { type: 'string' },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help) return console.log(USAGE);
  const uri = process.env.SHOPNEX_TEST_MONGODB_URI;
  if (!uri?.includes('replicaSet=')) throw new Error('Set SHOPNEX_TEST_MONGODB_URI. See --help.');

  const shopSize = wholeNumber('shop-size', values['shop-size']);
  if (values.replay) {
    const worker = startWorker(uri);
    const result = await worker.run({ seed: values.replay, orders: shopSize });
    worker.stop();
    console.log(JSON.stringify({ ...result, violations: result.violations.length }));
    if (result.violations.length > 0) {
      console.error(describeProblems(result, shopSize));
      process.exitCode = 1;
    }
    return;
  }

  const target = wholeNumber('orders', values.orders);
  const progress = Progress.open(values.seed, shopSize);
  const minutes = values['max-minutes'] ? wholeNumber('max-minutes', values['max-minutes']) : null;
  const deadline = minutes ? Date.now() + minutes * 60_000 : Infinity;
  console.log(`Seed "${values.seed}". Progress is kept in ${progress.file}`);
  if (progress.totals.shops > 0) console.log(`Continuing after ${progress.describe()}`);

  let interrupted = false;
  process.once('SIGINT', () => (interrupted = true));
  const isDone = () => interrupted || progress.totals.orders >= target || Date.now() > deadline;

  await Promise.all(
    Array.from({ length: wholeNumber('workers', values.workers) }, async () => {
      const worker = startWorker(uri);
      try {
        while (!isDone()) {
          const seed = progress.nextSeed();
          const result = await worker.run({ seed, orders: shopSize });
          progress.record(result);
          if (result.violations.length > 0) console.error(describeProblems(result, shopSize));
          if (progress.totals.shops % 20 === 0) console.log(progress.describe());
        }
      } finally {
        worker.stop();
      }
    }),
  );

  console.log(`${progress.describe()}\n${progress.describeFaults()}`);
  const { orders, brokenShops } = progress.totals;
  if (orders < target) console.log(`${target - orders} of ${target} orders are still to run.`);
  if (brokenShops > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
