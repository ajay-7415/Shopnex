import mongoose, { Document, Schema } from 'mongoose';
import { injectable } from 'tsyringe';
import { ISession, SessionContext, SessionRevokeReason } from '../../domain/entities/Session';
import {
  CreateSessionData,
  ISessionRepository,
} from '../../application/interfaces/ISessionRepository';

interface ISessionDocument extends Omit<ISession, 'id' | 'userId'>, Document<string> {
  userId: mongoose.Types.ObjectId;
}

const SessionSchema = new Schema<ISessionDocument>(
  {
    _id: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true },
    previousTokenHash: { type: String, default: null },
    userAgent: { type: String, default: null, maxlength: 512 },
    ip: { type: String, default: null, maxlength: 64 },
    lastUsedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    revokedReason: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// MongoDB deletes sessions once their refresh token can no longer be used.
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SessionModel = mongoose.model<ISessionDocument>('Session', SessionSchema);

const clip = (value: string | null | undefined, max: number) =>
  value ? value.slice(0, max) : null;

@injectable()
export class MongoSessionRepository implements ISessionRepository {
  private toEntity(doc: ISessionDocument): ISession {
    return {
      id: String(doc._id),
      userId: doc.userId.toString(),
      tokenHash: doc.tokenHash,
      previousTokenHash: doc.previousTokenHash ?? null,
      userAgent: doc.userAgent ?? null,
      ip: doc.ip ?? null,
      createdAt: doc.createdAt,
      lastUsedAt: doc.lastUsedAt,
      expiresAt: doc.expiresAt,
      revokedAt: doc.revokedAt ?? null,
      revokedReason: (doc.revokedReason as SessionRevokeReason | null) ?? null,
    };
  }

  async create(data: CreateSessionData): Promise<ISession> {
    const doc = await SessionModel.create({
      _id: data.id,
      userId: new mongoose.Types.ObjectId(data.userId),
      tokenHash: data.tokenHash,
      userAgent: clip(data.userAgent, 512),
      ip: clip(data.ip, 64),
      lastUsedAt: new Date(),
      expiresAt: data.expiresAt,
    });
    return this.toEntity(doc);
  }

  async findById(id: string): Promise<ISession | null> {
    const doc = await SessionModel.findById(id);
    return doc ? this.toEntity(doc) : null;
  }

  async rotate(
    id: string,
    expectedHash: string,
    nextHash: string,
    expiresAt: Date,
    context: SessionContext,
  ): Promise<boolean> {
    const result = await SessionModel.updateOne(
      { _id: id, tokenHash: expectedHash, revokedAt: null },
      {
        $set: {
          tokenHash: nextHash,
          previousTokenHash: expectedHash,
          expiresAt,
          lastUsedAt: new Date(),
          ...(context.userAgent && { userAgent: clip(context.userAgent, 512) }),
          ...(context.ip && { ip: clip(context.ip, 64) }),
        },
      },
    );
    return result.modifiedCount === 1;
  }

  async revoke(id: string, reason: SessionRevokeReason): Promise<void> {
    await SessionModel.updateOne(
      { _id: id, revokedAt: null },
      { $set: { revokedAt: new Date(), revokedReason: reason } },
    );
  }

  async revokeAllForUser(
    userId: string,
    reason: SessionRevokeReason,
    exceptSessionId?: string,
  ): Promise<number> {
    if (!mongoose.Types.ObjectId.isValid(userId)) return 0;
    const result = await SessionModel.updateMany(
      {
        userId: new mongoose.Types.ObjectId(userId),
        revokedAt: null,
        ...(exceptSessionId && { _id: { $ne: exceptSessionId } }),
      },
      { $set: { revokedAt: new Date(), revokedReason: reason } },
    );
    return result.modifiedCount;
  }

  async listActiveForUser(userId: string): Promise<ISession[]> {
    if (!mongoose.Types.ObjectId.isValid(userId)) return [];
    const docs = await SessionModel.find({
      userId: new mongoose.Types.ObjectId(userId),
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    }).sort({ lastUsedAt: -1 });
    return docs.map((doc) => this.toEntity(doc));
  }
}
