import mongoose, { Document, Schema } from 'mongoose';
import { JobStatus } from '../../domain/entities/Job';

export interface IJobDocument extends Document {
  type: string;
  payload: Record<string, unknown>;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  runAt: Date;
  lockedUntil: Date | null;
  lastError: string | null;
  dedupeKey: string | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Completed jobs are removed by MongoDB a week after they finish. */
export const COMPLETED_JOB_TTL_SECONDS = 7 * 24 * 60 * 60;

const JobSchema = new Schema<IJobDocument>(
  {
    type: { type: String, required: true, index: true },
    payload: { type: Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: Object.values(JobStatus),
      default: JobStatus.PENDING,
      required: true,
    },
    attempts: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 5, min: 1 },
    runAt: { type: Date, required: true },
    lockedUntil: { type: Date, default: null },
    lastError: { type: String, default: null, maxlength: 2000 },
    dedupeKey: { type: String, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true, minimize: false },
);

// Claim query: due pending jobs, oldest first.
JobSchema.index({ status: 1, runAt: 1 });
// Expired leases of crashed workers.
JobSchema.index({ status: 1, lockedUntil: 1 });
// Idempotent enqueue.
JobSchema.index(
  { dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } },
);
// Housekeeping.
JobSchema.index(
  { completedAt: 1 },
  {
    expireAfterSeconds: COMPLETED_JOB_TTL_SECONDS,
    partialFilterExpression: { status: 'COMPLETED' },
  },
);

export const JobModel = mongoose.model<IJobDocument>('Job', JobSchema);
