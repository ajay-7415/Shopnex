import { ISession, SessionContext, SessionRevokeReason } from '../../domain/entities/Session';
import {
  CreateSessionData,
  ISessionRepository,
} from '../../application/interfaces/ISessionRepository';

/** Process-local session store used by tests; same rules as the MongoDB one. */
export class InMemorySessionRepository implements ISessionRepository {
  private readonly sessions = new Map<string, ISession>();

  async create(data: CreateSessionData): Promise<ISession> {
    const now = new Date();
    const session: ISession = {
      id: data.id,
      userId: data.userId,
      tokenHash: data.tokenHash,
      previousTokenHash: null,
      userAgent: data.userAgent ?? null,
      ip: data.ip ?? null,
      createdAt: now,
      lastUsedAt: now,
      expiresAt: data.expiresAt,
      revokedAt: null,
      revokedReason: null,
    };
    this.sessions.set(session.id, session);
    return { ...session };
  }

  async findById(id: string): Promise<ISession | null> {
    const session = this.sessions.get(id);
    return session ? { ...session } : null;
  }

  async rotate(
    id: string,
    expectedHash: string,
    nextHash: string,
    expiresAt: Date,
    context: SessionContext,
  ): Promise<boolean> {
    const session = this.sessions.get(id);
    if (!session || session.revokedAt || session.tokenHash !== expectedHash) return false;
    session.previousTokenHash = session.tokenHash;
    session.tokenHash = nextHash;
    session.expiresAt = expiresAt;
    session.lastUsedAt = new Date();
    session.userAgent = context.userAgent ?? session.userAgent;
    session.ip = context.ip ?? session.ip;
    return true;
  }

  async revoke(id: string, reason: SessionRevokeReason): Promise<void> {
    const session = this.sessions.get(id);
    if (session && !session.revokedAt) {
      session.revokedAt = new Date();
      session.revokedReason = reason;
    }
  }

  async revokeAllForUser(
    userId: string,
    reason: SessionRevokeReason,
    exceptSessionId?: string,
  ): Promise<number> {
    let count = 0;
    for (const session of this.sessions.values()) {
      if (session.userId === userId && !session.revokedAt && session.id !== exceptSessionId) {
        session.revokedAt = new Date();
        session.revokedReason = reason;
        count += 1;
      }
    }
    return count;
  }

  async listActiveForUser(userId: string): Promise<ISession[]> {
    const now = Date.now();
    return [...this.sessions.values()]
      .filter((s) => s.userId === userId && !s.revokedAt && s.expiresAt.getTime() > now)
      .sort((a, b) => b.lastUsedAt.getTime() - a.lastUsedAt.getTime())
      .map((s) => ({ ...s }));
  }
}
