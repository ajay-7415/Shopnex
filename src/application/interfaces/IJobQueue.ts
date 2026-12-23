import { IJob } from '../../domain/entities/Job';

export interface EnqueueOptions {
  /** Wait this long before the first attempt. */
  delayMs?: number;
  /** Total attempts before the job is marked DEAD. Defaults to 5. */
  maxAttempts?: number;
  /** A second enqueue with the same key is ignored while the first job exists. */
  dedupeKey?: string;
}

/** Producer side: services call this to schedule work. */
export interface IJobQueue {
  enqueue<TPayload extends Record<string, unknown>>(
    type: string,
    payload: TPayload,
    options?: EnqueueOptions,
  ): Promise<IJob<TPayload>>;
}

export interface JobStats {
  pending: number;
  processing: number;
  completed: number;
  dead: number;
}

/** Identifies one claim of a job. Each claim raises `attempts`, so an outdated one is noticed. */
export type JobClaim = Pick<IJob, 'id' | 'attempts'>;

/** Worker side: claims, completes and fails jobs. */
export interface IJobStore extends IJobQueue {
  /** Atomically leases the next due job, or returns null when none is due. */
  claimNext(now: Date, leaseMs: number): Promise<IJob | null>;
  /**
   * Marks a job done and clears its payload, which may hold secrets such as reset tokens.
   * Does nothing if the lease ran out and another worker has claimed the job since.
   */
  complete(claim: JobClaim): Promise<void>;
  /**
   * Schedules a retry at `retryAt`, or marks the job DEAD when `retryAt` is null.
   * Does nothing for an outdated claim, like `complete`.
   */
  fail(claim: JobClaim, error: string, retryAt: Date | null): Promise<void>;
  /** Moves a DEAD job back to PENDING so it runs again. */
  retry(id: string): Promise<IJob | null>;
  stats(): Promise<JobStats>;
  listDead(limit: number): Promise<IJob[]>;
}
