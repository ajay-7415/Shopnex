import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import mongoose from 'mongoose';
import { JobStatus } from '../../src/domain/entities/Job';
import { MongoTransactionRunner } from '../../src/infrastructure/database/MongoTransactionRunner';
import { JobModel } from '../../src/infrastructure/jobs/JobModel';
import { watchConnectionPool, watchJobQueue } from '../../src/infrastructure/metrics/startMetrics';
import { registry } from '../../src/shared/metrics/metrics';

const mongoUri = process.env.SHOPNEX_TEST_MONGODB_URI;
const describeWithMongo = mongoUri ? describe : describe.skip;

describeWithMongo('Metrics about MongoDB', () => {
  beforeAll(async () => {
    mongoose.set('transactionAsyncLocalStorage', true);
    await mongoose.connect(mongoUri!, {
      dbName: `shopnex_metrics_test_${randomUUID().replace(/-/g, '')}`,
      serverSelectionTimeoutMS: 5_000,
      maxPoolSize: 2,
      // Index builds would use the connections that the tests count.
      autoIndex: false,
      // Supply the OS module directly so Jest's VM can build MongoDB handshake metadata.
      runtimeAdapters: { os },
    });
    watchConnectionPool(mongoose.connection.getClient());
    watchJobQueue();
  }, 60_000);

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  it('shows connections in use and operations that wait for one', async () => {
    const pool = async () => ({
      inUse: await registry.getSingleMetricAsString('mongodb_pool_connections_in_use'),
      waiting: await registry.getSingleMetricAsString('mongodb_pool_waiting'),
      max: await registry.getSingleMetricAsString('mongodb_pool_max_connections'),
    });
    await JobModel.create([{ type: 'slow', runAt: new Date() }]);
    const slowReads = (length: number) =>
      Array.from({ length }, () =>
        JobModel.findOne({ type: 'slow', $where: 'sleep(500) || true' }).exec(),
      );
    // Opens both connections first, which can take a while.
    await Promise.all(slowReads(2));
    const reads = slowReads(5);
    await new Promise((resolve) => setTimeout(resolve, 200));
    const busy = await pool();
    await Promise.all(reads);
    const idle = await pool();
    await JobModel.deleteMany();

    expect(busy.max).toMatch(/ 2$/m);
    expect(busy.inUse).toMatch(/ 2$/m);
    expect(busy.waiting).toMatch(/ 3$/m);
    expect(idle.inUse).toMatch(/ 0$/m);
    expect(idle.waiting).toMatch(/ 0$/m);
    expect(await registry.getSingleMetricAsString('mongodb_pool_wait_seconds')).toMatch(
      /mongodb_pool_wait_seconds_count [1-9]/,
    );
  });

  it('reports unfinished jobs and how late the oldest one is', async () => {
    const job = (status: JobStatus, runAt: number) => ({ type: 'email', status, runAt });
    const now = Date.now();
    await JobModel.create([
      job(JobStatus.PENDING, now - 90_000),
      job(JobStatus.PENDING, now + 90_000),
      job(JobStatus.DEAD, now - 900_000),
      job(JobStatus.COMPLETED, now - 900_000),
    ]);

    const text = await registry.metrics();

    expect(text).toContain('job_queue_jobs{status="pending"} 2');
    expect(text).toContain('job_queue_jobs{status="processing"} 0');
    expect(text).toContain('job_queue_jobs{status="dead"} 1');
    expect(text).not.toContain('status="completed"');
    const oldest = Number(/^job_queue_oldest_due_seconds\{queue="jobs"\} (.+)$/m.exec(text)![1]);
    expect(oldest).toBeGreaterThanOrEqual(90);
    expect(oldest).toBeLessThan(150);
  });

  it('still answers when the job queue cannot be read', async () => {
    jest.spyOn(JobModel, 'countDocuments').mockImplementation(() => {
      throw new Error('no primary');
    });

    const text = await registry.metrics();

    expect(text).toContain('mongodb_pool_max_connections 2');
    expect(text).not.toMatch(/^job_queue_(jobs|oldest_due_seconds)/m);
  });

  it('counts a transaction that runs again after a conflict', async () => {
    const [{ _id }] = await JobModel.create([{ type: 'email', runAt: new Date() }]);
    const retries = async () =>
      (await registry.getSingleMetric('mongodb_transaction_retries_total')!.get()).values[0].value;
    const before = await retries();
    let attempts = 0;

    await new MongoTransactionRunner().run(async () => {
      await JobModel.findById(_id);
      if (attempts++ === 0) {
        // Outside the transaction, as another request would be.
        await JobModel.collection.updateOne({ _id }, { $set: { type: 'changed' } });
      }
      await JobModel.updateOne({ _id }, { $inc: { attempts: 1 } });
    });

    expect(attempts).toBe(2);
    expect((await retries()) - before).toBe(1);
  });
});
