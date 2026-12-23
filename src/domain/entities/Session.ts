/**
 * One signed-in device. Each session holds the hash of its current refresh
 * token; refreshing rotates it. Presenting an old token again means the token
 * was copied, so every session of that user is revoked.
 */
export type SessionRevokeReason =
  | 'logout'
  | 'logout_all'
  | 'revoked_by_user'
  | 'password_changed'
  | 'refresh_token_reuse'
  | 'account_deactivated';

export interface ISession {
  id: string;
  userId: string;
  /** SHA-256 of the current refresh token. */
  tokenHash: string;
  /** SHA-256 of the token it replaced at `lastUsedAt`. */
  previousTokenHash: string | null;
  userAgent: string | null;
  ip: string | null;
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: SessionRevokeReason | null;
}

/** Device details captured when a session is created or refreshed. */
export interface SessionContext {
  userAgent?: string | null;
  ip?: string | null;
}
