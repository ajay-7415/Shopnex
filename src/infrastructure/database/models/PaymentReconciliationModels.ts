import mongoose, { Schema } from 'mongoose';
import {
  IPaymentMismatch,
  IReconciliationRun,
  PaymentMismatchType,
} from '../../../domain/entities/PaymentMismatch';

const RETENTION_SECONDS = 90 * 24 * 60 * 60;

export type MismatchDocument = Omit<IPaymentMismatch, 'id'> & { _id: string };
export type ReconciliationRunDocument = Omit<IReconciliationRun, 'id'> & { _id: string };

const MismatchSchema = new Schema<MismatchDocument>(
  {
    // Type and session, so that finding a problem again never adds a second record.
    _id: { type: String, required: true },
    type: { type: String, enum: Object.values(PaymentMismatchType), required: true },
    stripeSessionId: { type: String, required: true },
    stripePaymentIntentId: { type: String, default: null },
    orderId: { type: String, required: true },
    stripeAmount: { type: Number, required: true },
    stripeRefunded: { type: Number, required: true },
    shopAmount: { type: Number, default: null },
    shopRefunded: { type: Number, default: null },
    orderStatus: { type: String, default: null },
    firstSeenAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    resolvedAt: { type: Date, default: null },
  },
  { versionKey: false },
);
MismatchSchema.index({ resolvedAt: 1, firstSeenAt: -1 });
// Open mismatches have no resolution date and are kept.
MismatchSchema.index(
  { resolvedAt: 1 },
  { name: 'resolved_retention', expireAfterSeconds: RETENTION_SECONDS },
);

const RunSchema = new Schema<ReconciliationRunDocument>(
  {
    _id: { type: String, required: true },
    trigger: { type: String, enum: ['schedule', 'admin'], required: true },
    status: { type: String, enum: ['RUNNING', 'COMPLETED', 'FAILED'], required: true },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date, default: null },
    checked: { type: Number, default: 0 },
    open: { type: Number, default: 0 },
    error: { type: String, default: null, maxlength: 500 },
  },
  { versionKey: false },
);
RunSchema.index(
  { startedAt: -1 },
  { name: 'run_retention', expireAfterSeconds: RETENTION_SECONDS },
);

export const PaymentMismatchModel = mongoose.model<MismatchDocument>(
  'PaymentMismatch',
  MismatchSchema,
);
export const ReconciliationRunModel = mongoose.model<ReconciliationRunDocument>(
  'ReconciliationRun',
  RunSchema,
);
