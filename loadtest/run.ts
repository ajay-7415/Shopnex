import './environment';
import { writeFileSync } from 'node:fs';
import os from 'node:os';
import { parseArgs } from 'node:util';
import mongoose from 'mongoose';
import { LoadClient, OperationSummary } from './client';
import { connect, createRandom, numberOptions } from './config';
import { Fixtures, loadFixtures, Scenario, SCENARIOS } from './scenarios';
import { ApiServer, ProcessStats } from './server';

interface ScenarioResult {
  visitors: number;
  process: ProcessStats;
  operations: Record<string, OperationSummary>;
}

const options = numberOptions({ visitors: 32, seconds: 10, warmup: 3, port: 3999 });
const { values: names } = parseArgs({
  options: { scenarios: { type: 'string' }, build: { type: 'string' }, out: { type: 'string' } },
  strict: false,
});

/** A closed loop: each visitor sends the next request once the last one is answered. */
async function applyLoad(
  scenario: Scenario,
  visitors: number,
  client: LoadClient,
  fixtures: Fixtures,
  seconds: number,
): Promise<void> {
  const end = Date.now() + seconds * 1000;
  await Promise.all(
    Array.from({ length: visitors }, async (_, index) => {
      const visitor = { client, fixtures, index, random: createRandom(index + 1) };
      while (Date.now() < end) await scenario.visit(visitor);
    }),
  );
}

async function runScenario(
  scenario: Scenario,
  server: ApiServer,
  client: LoadClient,
  fixtures: Fixtures,
): Promise<ScenarioResult> {
  const visitors = scenario.visitors ?? options.visitors;
  await applyLoad(scenario, visitors, client, fixtures, options.warmup);
  client.reset();
  await server.resetStats();
  await applyLoad(scenario, visitors, client, fixtures, options.seconds);
  const operations = client.summarize();
  return { visitors, process: await server.stats(), operations };
}

const sum = (rows: mongoose.mongo.Document[]): number => rows[0]?.total ?? 0;

async function unitsInStock(db: mongoose.mongo.Db): Promise<number> {
  const pipeline = [{ $group: { _id: null, total: { $sum: '$stock' } } }];
  return sum(await db.collection('products').aggregate(pipeline).toArray());
}

async function unitsOrderedSince(db: mongoose.mongo.Db, since: Date): Promise<number> {
  const pipeline = [
    { $match: { createdAt: { $gte: since } } },
    { $unwind: '$items' },
    { $group: { _id: null, total: { $sum: '$items.quantity' } } },
  ];
  return sum(await db.collection('orders').aggregate(pipeline).toArray());
}

/** Removes what the run added, so the next run starts from the same data. */
async function removeOrdersSince(db: mongoose.mongo.Db, since: Date): Promise<void> {
  await db.collection('orders').deleteMany({ createdAt: { $gte: since } });
  await db.collection('jobs').deleteMany({ createdAt: { $gte: since } });
  await db.collection('sessions').deleteMany({ createdAt: { $gte: since } });
  await db.collection('carts').deleteMany({});
}

async function main(): Promise<void> {
  const selected = names.scenarios ? String(names.scenarios).split(',') : Object.keys(SCENARIOS);
  const unknown = selected.filter((name) => !(name in SCENARIOS));
  if (unknown.length > 0) {
    throw new Error(`Unknown scenario ${unknown}. Known: ${Object.keys(SCENARIOS).join(', ')}`);
  }

  const db = await connect();
  const fixtures = await loadFixtures(db);
  const environment = {
    cpu: `${os.cpus()[0].model.trim()}, ${os.cpus().length} threads`,
    memoryGb: Math.round(os.totalmem() / 1024 ** 3),
    platform: `${os.type()} ${os.release()}`,
    node: process.version,
    mongodb: (await db.admin().serverInfo()).version as string,
    products: await db.collection('products').estimatedDocumentCount(),
    orders: await db.collection('orders').estimatedDocumentCount(),
    seconds: options.seconds,
  };
  console.log(environment);

  const startedAt = new Date();
  const stockBefore = await unitsInStock(db);
  const results: Record<string, ScenarioResult> = {};
  const server = await ApiServer.start(options.port, String(names.build ?? 'dist'));
  const client = new LoadClient(options.port);
  try {
    for (const name of selected) {
      const result = await runScenario(SCENARIOS[name], server, client, fixtures);
      results[name] = result;
      console.log(`\n${name}: ${SCENARIOS[name].description} (${result.visitors} visitors)`);
      console.table(result.operations, [
        'requests',
        'perSecond',
        'p50Ms',
        'p95Ms',
        'p99Ms',
        'maxMs',
      ]);
      for (const [operation, { errors }] of Object.entries(result.operations)) {
        if (Object.keys(errors).length > 0) console.log(`  failed: ${operation}`, errors);
      }
      console.log(' ', JSON.stringify(result.process));
    }
  } finally {
    client.close();
    await server.stop();
  }

  const sold = stockBefore - (await unitsInStock(db));
  const ordered = await unitsOrderedSince(db, startedAt);
  await removeOrdersSince(db, startedAt);
  if (names.out) {
    writeFileSync(String(names.out), JSON.stringify({ environment, results }, null, 2));
  }
  console.log(`\nStock check: ${ordered} units ordered, ${sold} units taken from stock`);
  if (sold !== ordered) throw new Error('Stock and orders disagree');
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
