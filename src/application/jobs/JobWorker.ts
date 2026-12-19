import { IJob } from '../../domain/entities/Job';
import { IJobStore } from '../interfaces/IJobQueue';
import { logger } from '../../shared/logger/Logger';
import { JobHandler, JobType, PermanentJobError } from './jobTypes';

export interface JobWorkerOptions {
  /** How long to wait between polls when the queue is empty. */
  pollIntervalMs?: number;
  /** How long a claimed job stays leased before another worker may take it. */
  leaseMs?: number;
  /** First retry delay; doubles on each attempt. */
  baseBackoffMs?: number;
  /** Upper bound on the retry delay. */
  maxBackoffMs?: number;
  /** Jobs processed in parallel. */
  concurrency?: number;
  /** Injected clock, for tests. */
  now?: () => Date;
}

const DEFAULTS = {
  pollIntervalMs: 1_000,
  leaseMs: 60_000,
  baseBackoffMs: 5_000,
  maxBackoffMs: 60 * 60 * 1000,
  concurrency: 4,
};

/**
 * Polls the job store, runs each job's handler and records the outcome.
 *
 * - Failures retry with exponential backoff until `maxAttempts`, then the job
 *   is marked DEAD and kept for an admin to inspect or replay.
 * - A PermanentJobError or an unknown job type goes straight to DEAD.
 * - stop() waits for jobs already running, so a deploy never cuts a send in half.
 */
export class JobWorker {
  private readonly handlers = new Map<string, JobHandler>();
  private readonly options: Required<Omit<JobWorkerOptions, 'now'>>;
  private readonly now: () => Date;
  private readonly inFlight = new Set<Promise<void>>();
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly store: IJobStore,
    options: JobWorkerOptions = {},
  ) {
    const { now, ...rest } = options;
    this.options = { ...DEFAULTS, ...rest };
    this.now = now ?? (() => new Date());
  }

  register<T extends JobType>(type: T, handler: JobHandler<T>): this {
    this.handlers.set(type, handler as JobHandler);
    return this;
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** Delay before the next attempt after `attempts` failures. */
  backoffFor(attempts: number): number {
    const delay = this.options.baseBackoffMs * 2 ** Math.max(0, attempts - 1);
    return Math.min(delay, this.options.maxBackoffMs);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    logger.info({ handlers: [...this.handlers.keys()] }, 'Job worker started');
    this.schedule(0);
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    await Promise.allSettled([...this.inFlight]);
    logger.info('Job worker stopped');
  }

  /**
   * Claims and runs up to `concurrency` due jobs. Returns how many ran.
   * Used by the polling loop and directly by tests.
   */
  async drain(): Promise<number> {
    let processed = 0;
    while (this.inFlight.size < this.options.concurrency) {
      const job = await this.store.claimNext(this.now(), this.options.leaseMs);
      if (!job) break;
      const task = this.run(job).finally(() => this.inFlight.delete(task));
      this.inFlight.add(task);
      processed += 1;
    }
    await Promise.allSettled([...this.inFlight]);
    return processed;
  }

  private schedule(delay: number): void {
    if (!this.running) return;
    this.timer = setTimeout(() => void this.tick(), delay);
    this.timer.unref?.();
  }

  private async tick(): Promise<void> {
    let processed = 0;
    try {
      processed = await this.drain();
    } catch (error) {
      logger.error({ err: error }, 'Job worker poll failed');
    }
    // Keep going straight away while there is work; otherwise wait.
    this.schedule(processed > 0 ? 0 : this.options.pollIntervalMs);
  }

  private async run(job: IJob): Promise<void> {
    const handler = this.handlers.get(job.type);
    const log = logger.child({ jobId: job.id, jobType: job.type, attempt: job.attempts });

    if (!handler) {
      log.error('No handler registered for job type; marking dead');
      await this.store.fail(job.id, `No handler for job type '${job.type}'`, null);
      return;
    }

    const started = Date.now();
    try {
      await handler(job.payload as never);
      await this.store.complete(job.id);
      log.info({ durationMs: Date.now() - started }, 'Job completed');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const permanent = error instanceof PermanentJobError;
      const exhausted = job.attempts >= job.maxAttempts;
      const retryAt =
        permanent || exhausted
          ? null
          : new Date(this.now().getTime() + this.backoffFor(job.attempts));

      await this.store.fail(job.id, message, retryAt);
      if (retryAt) {
        log.warn({ err: message, retryAt }, 'Job failed; will retry');
      } else {
        log.error({ err: message, permanent }, 'Job failed for good; marked dead');
      }
    }
  }
}
