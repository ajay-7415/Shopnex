import mongoose from 'mongoose';
import { injectable } from 'tsyringe';
import { IJob, JobStatus } from '../../domain/entities/Job';
import {
  EnqueueOptions,
  IJobStore,
  JobClaim,
  JobStats,
} from '../../application/interfaces/IJobQueue';
import { IJobDocument, JobModel } from './JobModel';

const DEFAULT_MAX_ATTEMPTS = 5;

/**
 * MongoDB-backed job store.
 *
 * Enqueue runs inside any open Mongoose transaction (the app enables
 * transactionAsyncLocalStorage), so a job is committed or rolled back together
 * with the change that caused it. Claims use findOneAndUpdate, so two workers
 * can never take the same job.
 */
@injectable()
export class MongoJobStore implements IJobStore {
  private toEntity<T = Record<string, unknown>>(doc: IJobDocument): IJob<T> {
    return {
      id: String(doc._id),
      type: doc.type,
      payload: (doc.payload ?? {}) as T,
      status: doc.status,
      attempts: doc.attempts,
      maxAttempts: doc.maxAttempts,
      runAt: doc.runAt,
      lockedUntil: doc.lockedUntil ?? null,
      lastError: doc.lastError ?? null,
      dedupeKey: doc.dedupeKey ?? null,
      completedAt: doc.completedAt ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }

  async enqueue<TPayload extends Record<string, unknown>>(
    type: string,
    payload: TPayload,
    options: EnqueueOptions = {},
  ): Promise<IJob<TPayload>> {
    const data = {
      type,
      payload,
      status: JobStatus.PENDING,
      maxAttempts: options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
      runAt: new Date(Date.now() + (options.delayMs ?? 0)),
      dedupeKey: options.dedupeKey ?? null,
    };
    try {
      const [doc] = await JobModel.create([data]);
      return this.toEntity<TPayload>(doc);
    } catch (error) {
      if (
        options.dedupeKey &&
        error instanceof mongoose.mongo.MongoServerError &&
        error.code === 11000
      ) {
        const existing = await JobModel.findOne({ dedupeKey: options.dedupeKey });
        if (existing) return this.toEntity<TPayload>(existing);
      }
      throw error;
    }
  }

  async claimNext(now: Date, leaseMs: number): Promise<IJob | null> {
    const doc = await JobModel.findOneAndUpdate(
      {
        $or: [
          { status: JobStatus.PENDING, runAt: { $lte: now } },
          { status: JobStatus.PROCESSING, lockedUntil: { $lte: now } },
        ],
      },
      {
        $set: {
          status: JobStatus.PROCESSING,
          lockedUntil: new Date(now.getTime() + leaseMs),
        },
        $inc: { attempts: 1 },
      },
      { sort: { runAt: 1 }, new: true },
    );
    return doc ? this.toEntity(doc) : null;
  }

  private held({ id, attempts }: JobClaim) {
    return { _id: id, status: JobStatus.PROCESSING, attempts };
  }

  async complete(claim: JobClaim): Promise<void> {
    await JobModel.updateOne(this.held(claim), {
      $set: {
        status: JobStatus.COMPLETED,
        payload: {},
        lockedUntil: null,
        lastError: null,
        completedAt: new Date(),
      },
    });
  }

  async fail(claim: JobClaim, error: string, retryAt: Date | null): Promise<void> {
    await JobModel.updateOne(this.held(claim), {
      $set: {
        status: retryAt ? JobStatus.PENDING : JobStatus.DEAD,
        lockedUntil: null,
        lastError: error.slice(0, 2000),
        ...(retryAt && { runAt: retryAt }),
      },
    });
  }

  async retry(id: string): Promise<IJob | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const doc = await JobModel.findOneAndUpdate(
      { _id: id, status: JobStatus.DEAD },
      { $set: { status: JobStatus.PENDING, attempts: 0, runAt: new Date(), lockedUntil: null } },
      { new: true },
    );
    return doc ? this.toEntity(doc) : null;
  }

  async stats(): Promise<JobStats> {
    const rows = await JobModel.aggregate<{ _id: JobStatus; count: number }>([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);
    const stats: JobStats = { pending: 0, processing: 0, completed: 0, dead: 0 };
    for (const row of rows) {
      stats[row._id.toLowerCase() as keyof JobStats] = row.count;
    }
    return stats;
  }

  async listDead(limit: number): Promise<IJob[]> {
    const docs = await JobModel.find({ status: JobStatus.DEAD })
      .sort({ updatedAt: -1 })
      .limit(limit)
      .select('-payload');
    return docs.map((doc) => this.toEntity(doc));
  }
}
