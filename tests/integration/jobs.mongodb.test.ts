import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import mongoose from 'mongoose';
import { JobStatus } from '../../src/domain/entities/Job';
import { JobModel } from '../../src/infrastructure/jobs/JobModel';
import { MongoJobStore } from '../../src/infrastructure/jobs/MongoJobStore';

const mongoUri = process.env.SHOPNEX_TEST_MONGODB_URI;
// These need transactions, so the server must be a replica set.
const describeWithReplicaSet = mongoUri?.includes('replicaSet=') ? describe : describe.skip;

describeWithReplicaSet('Job queue in MongoDB', () => {
  const LEASE_MS = 60_000;
  const store = new MongoJobStore();
  const later = (ms: number) => new Date(Date.now() + ms);

  beforeAll(async () => {
    mongoose.set('transactionAsyncLocalStorage', true);
    await mongoose.connect(mongoUri!, {
      dbName: `shopnex_jobs_test_${randomUUID().replace(/-/g, '')}`,
      serverSelectionTimeoutMS: 5_000,
      // Supply the OS module directly so Jest's VM can build MongoDB handshake metadata.
      runtimeAdapters: { os },
    });
    await JobModel.init();
  }, 30_000);

  beforeEach(async () => {
    await JobModel.deleteMany({});
  });

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  it('ignores a worker whose lease ran out', async () => {
    await store.enqueue('email', { orderId: 'o1' });
    const slow = await store.claimNext(later(1_000), LEASE_MS);
    const next = await store.claimNext(later(2 * LEASE_MS), LEASE_MS);
    expect(next).toMatchObject({ id: slow!.id, attempts: 2 });

    await store.complete(slow!);
    await expect(JobModel.findById(slow!.id)).resolves.toMatchObject({
      status: JobStatus.PROCESSING,
      payload: { orderId: 'o1' },
    });

    await store.complete(next!);
    await store.fail(slow!, 'SMTP timeout', later(0));
    await expect(JobModel.findById(slow!.id)).resolves.toMatchObject({
      status: JobStatus.COMPLETED,
      lastError: null,
    });
  });

  it('accepts a repeated key inside a transaction', async () => {
    const key = { dedupeKey: 'order-status:o1:SHIPPED' };
    const first = await store.enqueue('email', { orderId: 'o1' }, key);

    const again = await mongoose.connection.transaction(() =>
      store.enqueue('email', { orderId: 'o1' }, key),
    );

    expect(again).toMatchObject({ id: first.id });
    await expect(JobModel.countDocuments()).resolves.toBe(1);
  });

  it('keeps one job when several requests add the same key together', async () => {
    const add = () => store.enqueue('email', { orderId: 'o1' }, { dedupeKey: 'welcome:u1' });
    const jobs = await Promise.all([
      ...Array.from({ length: 5 }, add),
      ...Array.from({ length: 5 }, () => mongoose.connection.transaction(add)),
    ]);

    expect(new Set(jobs.map(({ id }) => id)).size).toBe(1);
    expect(jobs[0]).toMatchObject({ status: JobStatus.PENDING, attempts: 0, maxAttempts: 5 });
    await expect(JobModel.countDocuments()).resolves.toBe(1);
  });
});
