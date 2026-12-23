import { ISession, SessionContext, SessionRevokeReason } from '../../domain/entities/Session';

export interface CreateSessionData extends SessionContext {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}

export interface ISessionRepository {
  create(data: CreateSessionData): Promise<ISession>;
  findById(id: string): Promise<ISession | null>;
  /**
   * Swaps the token hash only if it still equals `expectedHash`, so two
   * concurrent refreshes with the same token cannot both succeed.
   */
  rotate(
    id: string,
    expectedHash: string,
    nextHash: string,
    expiresAt: Date,
    context: SessionContext,
  ): Promise<boolean>;
  revoke(id: string, reason: SessionRevokeReason): Promise<void>;
  /** Revokes every live session of the user, optionally keeping one. Returns how many. */
  revokeAllForUser(
    userId: string,
    reason: SessionRevokeReason,
    exceptSessionId?: string,
  ): Promise<number>;
  listActiveForUser(userId: string): Promise<ISession[]>;
}
