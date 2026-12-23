import 'reflect-metadata';
import mongoose from 'mongoose';
import { simulate, SimulationReport } from './simulate';

export interface ShopRequest {
  seed: string;
  orders: number;
}

export type ShopResult = Omit<SimulationReport, 'evidence'> & { durationMs: number };

/** Runs shops sent by the parent process, one at a time, in a database of its own. */
async function main(uri: string): Promise<void> {
  mongoose.set('transactionAsyncLocalStorage', true);
  await mongoose.connect(uri, {
    // Never the database named in the URI, because each shop starts by emptying it.
    dbName: `shopnex_simulation_${process.pid}`,
    // Nothing here must survive a power cut, so do not wait for the disk.
    writeConcern: { w: 1 },
    serverSelectionTimeoutMS: 5_000,
  });
  await Promise.all(Object.values(mongoose.connection.models).map((model) => model.init()));

  process.on('message', ({ seed, orders }: ShopRequest) => {
    const startedAt = performance.now();
    simulate({ seed, orders })
      .then(({ evidence: _evidence, ...report }) => {
        const durationMs = Math.round(performance.now() - startedAt);
        process.send?.({ ...report, durationMs } satisfies ShopResult);
      })
      .catch(fail);
  });
  process.on('disconnect', () => {
    mongoose.connection
      .dropDatabase()
      .then(() => mongoose.disconnect())
      .then(() => process.exit(0), fail);
  });
  process.send?.('ready');
}

function fail(error: unknown): void {
  console.error(error);
  process.exit(1);
}

main(process.argv[2]).catch(fail);
