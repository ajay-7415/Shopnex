import './environment';
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import mongoose from 'mongoose';
import { CallOptions, LoadClient } from './client';
import { connect, numberOptions } from './config';
import { Fixtures, loadFixtures } from './scenarios';
import { ApiServer } from './server';

interface QueryRow {
  request: string;
  ms: number;
  operation: string;
  plan: string;
  keysExamined: number;
  docsExamined: number;
  returned: number;
  /** MongoDB collected and sorted the matches instead of reading them in index order. */
  sortsInMemory: boolean;
}

const options = numberOptions({ port: 3998 });
const { values } = parseArgs({
  options: { build: { type: 'string' }, out: { type: 'string' } },
  strict: false,
});

function requests(fixtures: Fixtures): [string, string, CallOptions?][] {
  const admin = { token: fixtures.adminToken };
  const buyer = { token: fixtures.buyers[0].token };
  const { productId } = fixtures.items[0];
  const categoryId = fixtures.categoryIds[0];
  return [
    ['list, newest', '/products?limit=20'],
    ['list, cheapest', '/products?limit=20&sortBy=price&sortOrder=asc'],
    ['list, top rated', '/products?limit=20&sortBy=averageRating'],
    ['list, by name', '/products?limit=20&sortBy=name&sortOrder=asc'],
    ['list, category', `/products?limit=20&categoryId=${categoryId}`],
    ['list, category by price', `/products?limit=20&categoryId=${categoryId}&sortBy=price`],
    ['list, price range', '/products?limit=20&minPrice=100&maxPrice=110'],
    ['list, in stock', '/products?limit=20&inStock=true'],
    ['list, tag', '/products?limit=20&tags=eco'],
    ['list, page 2000', '/products?limit=20&page=2000'],
    ['featured', '/products/featured'],
    ['search, common word', '/products?limit=20&search=leather'],
    ['search, one product', '/products?limit=20&search=SKU-4321'],
    ['search, no match', '/products?limit=20&search=zeppelin'],
    ['product', `/products/${productId}`],
    ['product reviews', `/reviews/products/${productId}`],
    ['category tree', '/categories/tree'],
    ['cart', '/cart', buyer],
    ['my orders', '/orders', buyer],
    ['admin overview', '/analytics/overview', admin],
    ['admin sales', '/analytics/sales', admin],
    ['admin top products', '/analytics/top-products', admin],
    ['admin order status', '/analytics/order-status', admin],
    ['admin orders', '/orders/admin/all?limit=20', admin],
    ['admin orders, delivered', '/orders/admin/all?limit=20&status=DELIVERED', admin],
    ['admin products', '/products/admin/all?limit=20', admin],
    ['admin reviews, pending', '/reviews/admin?status=PENDING', admin],
    ['admin users', '/users?limit=20', admin],
    ['admin inventory', '/inventory?limit=20', admin],
    ['admin low stock', '/inventory?lowStockOnly=true&limit=20', admin],
    ['admin low stock alerts', '/inventory/low-stock', admin],
    ['admin job stats', '/jobs/stats', admin],
    ['admin dead jobs', '/jobs/dead', admin],
  ];
}

function describe(request: string, entry: mongoose.mongo.Document): QueryRow {
  const command = entry.command as Record<string, unknown>;
  const kind = ['find', 'aggregate', 'count', 'findAndModify', 'update', 'insert', 'distinct'].find(
    (name) => name in command,
  );
  return {
    request,
    ms: entry.millis,
    operation: `${kind ?? entry.op} ${String(entry.ns).split('.').slice(1).join('.')}`,
    plan: entry.planSummary ?? '',
    keysExamined: entry.keysExamined ?? 0,
    docsExamined: entry.docsExamined ?? 0,
    returned: entry.nreturned ?? 0,
    sortsInMemory: entry.hasSortStage === true,
  };
}

/** Sends each request once and prints every query MongoDB ran for it. */
async function main(): Promise<void> {
  const db = await connect();
  const fixtures = await loadFixtures(db);
  const server = await ApiServer.start(options.port, String(values.build ?? 'dist'), {
    // Its polling would show up between the queries of the requests.
    JOB_WORKER_ENABLED: 'false',
  });
  const client = new LoadClient(options.port);
  const rows: QueryRow[] = [];
  try {
    await db.command({ profile: 0 });
    await db
      .collection('system.profile')
      .drop()
      .catch(() => false);
    // The default of 1 MB drops the first entries before they are read.
    await db.createCollection('system.profile', { capped: true, size: 32 * 1024 * 1024 });
    await db.command({ profile: 2 });
    for (const [name, path, call] of requests(fixtures)) {
      const since = new Date();
      if (!(await client.call(name, path, call))) throw new Error(`'${name}' failed`);
      const entries = await db
        .collection('system.profile')
        .find({ ts: { $gte: since }, ns: { $not: /system\.profile$/ } })
        .sort({ ts: 1 })
        .toArray();
      rows.push(...entries.map((entry) => describe(name, entry)));
    }
  } finally {
    await db.command({ profile: 0 });
    client.close();
    await server.stop();
  }
  console.table(rows);
  if (values.out) writeFileSync(String(values.out), JSON.stringify(rows, null, 2));
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
