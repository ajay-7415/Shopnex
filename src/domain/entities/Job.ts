/**
 * A unit of background work, stored durably so it survives restarts and is
 * retried when it fails. Jobs are written in the same database transaction as
 * the change that caused them (transactional outbox), so an email is queued
 * only if the order it describes was really saved.
 */
export enum JobStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  /** Gave up after the last allowed attempt; kept for inspection and replay. */
  DEAD = 'DEAD',
}

export interface IJob<TPayload = Record<string, unknown>> {
  id: string;
  type: string;
  payload: TPayload;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  /** Earliest time the job may run. Moves forward on each retry. */
  runAt: Date;
  /** While PROCESSING, the worker's lease. A crashed worker's job is picked up after it. */
  lockedUntil: Date | null;
  lastError: string | null;
  /** Optional key that makes enqueueing idempotent. */
  dedupeKey: string | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
