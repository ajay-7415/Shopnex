import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { inject, injectable } from 'tsyringe';
import { ISessionRepository } from '../interfaces/ISessionRepository';
import { AuthTokens } from '../dtos/auth.dto';
import { IUser } from '../../domain/entities/User';
import { ISession, SessionContext, SessionRevokeReason } from '../../domain/entities/Session';
import { AuthenticationError, NotFoundError } from '../../shared/errors';
import { logger } from '../../shared/logger/Logger';
import { env } from '../../config/env';

export interface SessionView {
  id: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
  current: boolean;
}

interface RefreshClaims {
  id: string;
  sid: string;
}

const INVALID_REFRESH = 'Invalid or expired refresh token';

/** How long after a rotation the replaced token counts as a late request, not as a stolen token. */
const REFRESH_RACE_MS = 10_000;

/**
 * Issues and rotates token pairs, one session per signed-in device.
 *
 * Refresh tokens are single use. Each refresh swaps the stored hash for the
 * new token's hash. If an already-used token comes back, someone copied it,
 * so every session of that user is revoked and they must sign in again. The
 * exception is a token replaced moments ago, as when two browser tabs refresh
 * together: that request is refused too, but the session goes on.
 */
@injectable()
export class SessionService {
  constructor(@inject('ISessionRepository') private readonly sessions: ISessionRepository) {}

  static hash(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /** Starts a new device session and returns its first token pair. */
  async start(user: IUser, context: SessionContext = {}): Promise<AuthTokens> {
    const sessionId = crypto.randomUUID();
    const { tokens, refreshExpiresAt } = this.sign(user, sessionId);
    await this.sessions.create({
      id: sessionId,
      userId: user.id,
      tokenHash: SessionService.hash(tokens.refreshToken),
      expiresAt: refreshExpiresAt,
      ...context,
    });
    return tokens;
  }

  /** Reads a refresh token's claims; returns null for tokens issued before sessions existed. */
  decodeRefresh(refreshToken: string): RefreshClaims | null {
    let decoded: string | jwt.JwtPayload;
    try {
      decoded = jwt.verify(refreshToken, env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
      throw new AuthenticationError(INVALID_REFRESH);
    }
    if (typeof decoded === 'string' || typeof decoded.id !== 'string') {
      throw new AuthenticationError(INVALID_REFRESH);
    }
    if (decoded.tokenUse !== undefined && decoded.tokenUse !== 'refresh') {
      throw new AuthenticationError(INVALID_REFRESH);
    }
    if (
      decoded.tokenUse === undefined &&
      (decoded.role !== undefined || decoded.email !== undefined)
    ) {
      throw new AuthenticationError(INVALID_REFRESH);
    }
    return typeof decoded.sid === 'string' ? { id: decoded.id, sid: decoded.sid } : null;
  }

  /** Rotates a session's refresh token. `user` must be the token's owner, already loaded. */
  async rotate(
    claims: RefreshClaims,
    refreshToken: string,
    user: IUser,
    context: SessionContext = {},
  ): Promise<AuthTokens> {
    const session = await this.sessions.findById(claims.sid);
    if (!session || session.userId !== claims.id || session.revokedAt) {
      throw new AuthenticationError(INVALID_REFRESH);
    }

    const presentedHash = SessionService.hash(refreshToken);
    if (presentedHash !== session.tokenHash) {
      const isJustReplaced =
        presentedHash === session.previousTokenHash &&
        Date.now() - session.lastUsedAt.getTime() < REFRESH_RACE_MS;
      if (!isJustReplaced) await this.reportReuse(session);
      throw new AuthenticationError(INVALID_REFRESH);
    }

    const { tokens, refreshExpiresAt } = this.sign(user, session.id);
    const rotated = await this.sessions.rotate(
      session.id,
      presentedHash,
      SessionService.hash(tokens.refreshToken),
      refreshExpiresAt,
      context,
    );
    if (!rotated) {
      // Another request rotated the token after this one read it.
      throw new AuthenticationError(INVALID_REFRESH);
    }
    return tokens;
  }

  async end(sessionId: string, reason: SessionRevokeReason = 'logout'): Promise<void> {
    await this.sessions.revoke(sessionId, reason);
  }

  async endAll(
    userId: string,
    reason: SessionRevokeReason,
    exceptSessionId?: string,
  ): Promise<number> {
    return this.sessions.revokeAllForUser(userId, reason, exceptSessionId);
  }

  async list(userId: string, currentSessionId?: string): Promise<SessionView[]> {
    const active = await this.sessions.listActiveForUser(userId);
    return active.map((session) => ({
      id: session.id,
      userAgent: session.userAgent,
      ip: session.ip,
      createdAt: session.createdAt,
      lastUsedAt: session.lastUsedAt,
      expiresAt: session.expiresAt,
      current: session.id === currentSessionId,
    }));
  }

  /** Signs one of the user's own devices out. */
  async revokeOwn(userId: string, sessionId: string): Promise<void> {
    const session = await this.sessions.findById(sessionId);
    if (!session || session.userId !== userId || session.revokedAt) {
      throw new NotFoundError('Session');
    }
    await this.sessions.revoke(sessionId, 'revoked_by_user');
  }

  private async reportReuse(session: ISession): Promise<void> {
    const revoked = await this.sessions.revokeAllForUser(session.userId, 'refresh_token_reuse');
    logger.warn(
      { userId: session.userId, sessionId: session.id, revoked },
      'Refresh token reuse detected; all sessions revoked',
    );
  }

  private sign(user: IUser, sessionId: string): { tokens: AuthTokens; refreshExpiresAt: Date } {
    const accessToken = jwt.sign(
      { id: user.id, email: user.email, role: user.role, sid: sessionId, tokenUse: 'access' },
      env.JWT_SECRET,
      {
        algorithm: 'HS256',
        expiresIn: env.JWT_ACCESS_EXPIRY as jwt.SignOptions['expiresIn'],
      },
    );
    const refreshToken = jwt.sign(
      { id: user.id, sid: sessionId, tokenUse: 'refresh' },
      env.JWT_SECRET,
      {
        algorithm: 'HS256',
        jwtid: crypto.randomUUID(),
        expiresIn: env.JWT_REFRESH_EXPIRY as jwt.SignOptions['expiresIn'],
      },
    );
    const { exp } = jwt.decode(refreshToken) as jwt.JwtPayload;
    return {
      tokens: { accessToken, refreshToken, expiresIn: env.JWT_ACCESS_EXPIRY },
      refreshExpiresAt: new Date((exp ?? 0) * 1000),
    };
  }
}
