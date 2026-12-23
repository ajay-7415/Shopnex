import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import mongoose from 'mongoose';
import { JobStatus } from '../../src/domain/entities/Job';
import { JobModel } from '../../src/infrastructure/jobs/JobModel';
import { MongoJobStore } from '../../src/infrastructure/jobs/MongoJobStore';

const mongoUri = process.env.SHOPNEX_TEST_MONGODB_URI;
const describeWithMongo = mongoUri ? describe : describe.skip;

describeWithMongo('Job queue in MongoDB', () => {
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
});
