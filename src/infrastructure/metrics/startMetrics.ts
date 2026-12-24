import { collectDefaultMetrics, Gauge, Histogram } from '@prometheus-io/client';
import mongoose from 'mongoose';
import { JobStatus } from '../../domain/entities/Job';
import { logger } from '../../shared/logger/Logger';
import { registry } from '../../shared/metrics/metrics';
import { JobModel } from '../jobs/JobModel';

const JOB_QUERY_LIMIT_MS = 2_000;
const registers = [registry];

/** Counts the connections in use and the requests that wait because all of them are. */
export function watchConnectionPool(client: mongoose.mongo.MongoClient): void {
  const inUse = new Set<string>();
  let waiting = 0;
  // Requests that started to wait before this was attached must not count below zero.
  const stopWaiting = () => (waiting = Math.max(0, waiting - 1));

  const waitTime = new Histogram({
    name: 'mongodb_pool_wait_seconds',
    help: 'Time an operation waited for a MongoDB connection.',
    buckets: [0.001, 0.005, 0.025, 0.1, 0.5, 1, 5, 10],
    registers,
  });
  new Gauge({
    name: 'mongodb_pool_connections_in_use',
    help: 'MongoDB connections busy with an operation or a transaction.',
    registers,
    collect() {
      this.set(inUse.size);
    },
  });
  new Gauge({
    name: 'mongodb_pool_waiting',
    help: 'Operations waiting for a free MongoDB connection.',
    registers,
    collect() {
      this.set(waiting);
    },
  });
  new Gauge({
    name: 'mongodb_pool_max_connections',
    help: 'Most MongoDB connections this instance opens to one server.',
    registers,
  }).set(client.options.maxPoolSize);

  client.on('connectionCheckOutStarted', () => waiting++);
  client.on('connectionCheckOutFailed', stopWaiting);
  client.on('connectionCheckedOut', ({ address, connectionId, durationMS }) => {
    stopWaiting();
    waitTime.observe(durationMS / 1000);
    inUse.add(`${address}/${connectionId}`);
  });
  client.on('connectionCheckedIn', ({ address, connectionId }) => {
    inUse.delete(`${address}/${connectionId}`);
  });
}

interface JobBacklog {
  oldestDueSeconds: number;
  jobs: { status: string; count: number }[];
}

async function readJobBacklog(): Promise<JobBacklog | null> {
  // Mongoose would hold the query back until the database returns, and the scrape with it.
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) return null;
  try {
    const now = new Date();
    const oldest = await JobModel.findOne({ status: JobStatus.PENDING, runAt: { $lte: now } })
      .sort({ runAt: 1 })
      .select('runAt')
      .maxTimeMS(JOB_QUERY_LIMIT_MS)
      .lean();
    // Finished jobs are left out: a busy shop has too many to count on each scrape.
    const statuses = [JobStatus.PENDING, JobStatus.PROCESSING, JobStatus.DEAD];
    const jobs = await Promise.all(
      statuses.map(async (status) => ({
        status: status.toLowerCase(),
        count: await JobModel.countDocuments({ status }).maxTimeMS(JOB_QUERY_LIMIT_MS),
      })),
    );
    return { oldestDueSeconds: oldest ? (now.getTime() - oldest.runAt.getTime()) / 1000 : 0, jobs };
  } catch (err) {
    // The other metrics matter most while the database has a problem.
    logger.warn({ err }, 'Could not read the job queue for metrics');
    return null;
  }
}

/** Reads the queue when Prometheus asks, once for both metrics. */
export function watchJobQueue(): void {
  let reading: Promise<JobBacklog | null> | null = null;
  const backlog = () => (reading ??= readJobBacklog().finally(() => (reading = null)));

  new Gauge({
    name: 'job_queue_oldest_due_seconds',
    help: 'How long the job that is due the longest has waited. 0 when none is due.',
    // Without a label the metric would report 0, meaning no delay, when the queue is unreadable.
    labelNames: ['queue'],
    registers,
    async collect() {
      const current = await backlog();
      this.reset();
      if (current) this.set({ queue: 'jobs' }, current.oldestDueSeconds);
    },
  });
  new Gauge({
    name: 'job_queue_jobs',
    help: 'Background jobs that are not finished, by status. All instances share one queue.',
    labelNames: ['status'],
    registers,
    async collect() {
      const current = await backlog();
      this.reset();
      for (const { status, count } of current?.jobs ?? []) this.set({ status }, count);
    },
  });
}

/** Call once, after connecting to MongoDB. */
export function startMetrics(): void {
  collectDefaultMetrics({ register: registry });
  watchConnectionPool(mongoose.connection.getClient());
  watchJobQueue();
}
