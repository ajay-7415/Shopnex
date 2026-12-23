import { randomUUID } from 'node:crypto';
import { IJob, JobStatus } from '../../domain/entities/Job';
import {
  EnqueueOptions,
  IJobStore,
  JobClaim,
  JobStats,
} from '../../application/interfaces/IJobQueue';

const DEFAULT_MAX_ATTEMPTS = 5;

/**
 * Process-local job store with the same semantics as MongoJobStore.
 * Used by the test suite and handy for local runs without a database.
 */
export class InMemoryJobStore implements IJobStore {
  private readonly jobs = new Map<string, IJob>();

  async enqueue<TPayload extends Record<string, unknown>>(
    type: string,
    payload: TPayload,
    options: EnqueueOptions = {},
  ): Promise<IJob<TPayload>> {
    if (options.dedupeKey) {
      const existing = [...this.jobs.values()].find((job) => job.dedupeKey === options.dedupeKey);
      if (existing) return existing as IJob<TPayload>;
    }
    const now = new Date();
    const job: IJob<TPayload> = {
      id: randomUUID(),
      type,
      payload,
      status: JobStatus.PENDING,
      attempts: 0,
      maxAttempts: options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
      runAt: new Date(now.getTime() + (options.delayMs ?? 0)),
      lockedUntil: null,
      lastError: null,
      dedupeKey: options.dedupeKey ?? null,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.jobs.set(job.id, job as IJob);
    return job;
  }

  async claimNext(now: Date, leaseMs: number): Promise<IJob | null> {
    const due = [...this.jobs.values()]
      .filter(
        (job) =>
          (job.status === JobStatus.PENDING && job.runAt <= now) ||
          (job.status === JobStatus.PROCESSING &&
            job.lockedUntil !== null &&
            job.lockedUntil <= now),
      )
      .sort((a, b) => a.runAt.getTime() - b.runAt.getTime())[0];
    if (!due) return null;
    due.status = JobStatus.PROCESSING;
    due.attempts += 1;
    due.lockedUntil = new Date(now.getTime() + leaseMs);
    due.updatedAt = now;
    return { ...due };
  }

  private held({ id, attempts }: JobClaim): IJob | undefined {
    const job = this.jobs.get(id);
    return job?.status === JobStatus.PROCESSING && job.attempts === attempts ? job : undefined;
  }

  async complete(claim: JobClaim): Promise<void> {
    const job = this.held(claim);
    if (!job) return;
    job.status = JobStatus.COMPLETED;
    job.payload = {};
    job.lockedUntil = null;
    job.lastError = null;
    job.completedAt = new Date();
    job.updatedAt = new Date();
  }

  async fail(claim: JobClaim, error: string, retryAt: Date | null): Promise<void> {
    const job = this.held(claim);
    if (!job) return;
    job.status = retryAt ? JobStatus.PENDING : JobStatus.DEAD;
    job.runAt = retryAt ?? job.runAt;
    job.lockedUntil = null;
    job.lastError = error.slice(0, 2000);
    job.updatedAt = new Date();
  }

  async retry(id: string): Promise<IJob | null> {
    const job = this.jobs.get(id);
    if (!job || job.status !== JobStatus.DEAD) return null;
    job.status = JobStatus.PENDING;
    job.attempts = 0;
    job.runAt = new Date();
    job.updatedAt = new Date();
    return { ...job };
  }

  async stats(): Promise<JobStats> {
    const stats: JobStats = { pending: 0, processing: 0, completed: 0, dead: 0 };
    for (const job of this.jobs.values()) {
      stats[job.status.toLowerCase() as keyof JobStats] += 1;
    }
    return stats;
  }

  async listDead(limit: number): Promise<IJob[]> {
    return [...this.jobs.values()]
      .filter((job) => job.status === JobStatus.DEAD)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .slice(0, limit)
      .map((job) => ({ ...job }));
  }

  /** Test helper: every job, newest last. */
  all(): IJob[] {
    return [...this.jobs.values()].map((job) => ({ ...job }));
  }

  clear(): void {
    this.jobs.clear();
  }
}
