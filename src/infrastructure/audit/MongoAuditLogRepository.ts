import mongoose, { Document, Schema } from 'mongoose';
import { injectable } from 'tsyringe';
import { IAuditLog, NewAuditLog } from '../../domain/entities/AuditLog';
import {
  AuditLogQuery,
  IAuditLogRepository,
} from '../../application/interfaces/IAuditLogRepository';
import { env } from '../../config/env';

interface IAuditLogDocument extends Omit<IAuditLog, 'id'>, Document {}

const AuditLogSchema = new Schema<IAuditLogDocument>(
  {
    actorId: { type: String, required: true, index: true },
    actorEmail: { type: String, required: true },
    actorRole: { type: String, required: true },
    action: { type: String, required: true, index: true },
    resourceType: { type: String, required: true },
    resourceId: { type: String, default: null },
    statusCode: { type: Number, required: true },
    requestId: { type: String, default: null },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
    changes: { type: Schema.Types.Mixed, default: null },
  },
  // Audit entries are never edited, so only a creation time is kept.
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false },
);

AuditLogSchema.index({ resourceType: 1, resourceId: 1, createdAt: -1 });
AuditLogSchema.index({ createdAt: -1 });
AuditLogSchema.index(
  { createdAt: 1 },
  { name: 'audit_retention', expireAfterSeconds: env.AUDIT_RETENTION_DAYS * 24 * 60 * 60 },
);

// Refuse in-place edits at the model level as well as by convention.
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne'] as const) {
  AuditLogSchema.pre(op, function () {
    throw new Error('Audit log entries are immutable');
  });
}

export const AuditLogModel = mongoose.model<IAuditLogDocument>('AuditLog', AuditLogSchema);

@injectable()
export class MongoAuditLogRepository implements IAuditLogRepository {
  private toEntity(doc: IAuditLogDocument): IAuditLog {
    return {
      id: String(doc._id),
      actorId: doc.actorId,
      actorEmail: doc.actorEmail,
      actorRole: doc.actorRole,
      action: doc.action,
      resourceType: doc.resourceType,
      resourceId: doc.resourceId ?? null,
      statusCode: doc.statusCode,
      requestId: doc.requestId ?? null,
      ip: doc.ip ?? null,
      userAgent: doc.userAgent ?? null,
      changes: (doc.changes as Record<string, unknown> | null) ?? null,
      createdAt: doc.createdAt,
    };
  }

  async append(entry: NewAuditLog): Promise<IAuditLog> {
    const doc = await AuditLogModel.create(entry);
    return this.toEntity(doc);
  }

  async search(query: AuditLogQuery) {
    const filter: Record<string, unknown> = {};
    if (query.actorId) filter.actorId = query.actorId;
    if (query.resourceType) filter.resourceType = query.resourceType;
    if (query.resourceId) filter.resourceId = query.resourceId;
    if (query.action) filter.action = query.action;
    if (query.from || query.to) {
      filter.createdAt = {
        ...(query.from && { $gte: query.from }),
        ...(query.to && { $lte: query.to }),
      };
    }
    const [docs, total] = await Promise.all([
      AuditLogModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit),
      AuditLogModel.countDocuments(filter),
    ]);
    return { logs: docs.map((doc) => this.toEntity(doc)), total };
  }
}
