import { injectable, inject } from 'tsyringe';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { IEmailService } from '../interfaces/IEmailService';
import { IUserRepository } from '../interfaces/IUserRepository';
import {
  RegisterDTO,
  LoginDTO,
  RefreshTokenDTO,
  ForgotPasswordDTO,
  ResetPasswordDTO,
  ChangePasswordDTO,
  AuthResponse,
  AuthTokens,
} from '../dtos/auth.dto';
import {
  ConflictError,
  AuthenticationError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors';
import { CustomerNotifier } from './CustomerNotifier';
import { env } from '../../config/env';
import { IUser } from '../../domain/entities/User';
import { UserRole } from '../../domain/enums/UserRole';
import { logger } from '../../shared/logger/Logger';

/** How long after a rotation the replaced token counts as a late request, not as a stolen token. */
const REFRESH_RACE_MS = 10_000;
const INVALID_REFRESH_TOKEN = 'Invalid or expired refresh token';

/**
 * Compared against when an account has no password to check, so unknown emails
 * take as long to reject as wrong passwords. It is the hash of a random value.
 */
const PLACEHOLDER_HASH = '$2b$12$MGRfe3MqFpWLXWVLELljnOticI8DrlouwD7nFNHBD.HCVuI6CmVQ6';

const sha256 = (value: string): string => crypto.createHash('sha256').update(value).digest('hex');

@injectable()
export class AuthService {
  constructor(
    @inject('UserRepository') private readonly userRepository: IUserRepository,
    @inject('IEmailService')
    private readonly emailService: Pick<IEmailService, 'sendPasswordReset'>,
    @inject(CustomerNotifier)
    private readonly notifier: Pick<CustomerNotifier, 'welcome'>,
  ) {}

  /**
   * Generates Access Token and Refresh Token for a user.
   */
  private generateTokens(user: IUser, family: string): AuthTokens {
    const payload = {
      id: user.id,
      email: user.email,
      role: user.role,
    };

    const accessToken = jwt.sign({ ...payload, tokenUse: 'access' }, env.JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: env.JWT_ACCESS_EXPIRY as jwt.SignOptions['expiresIn'],
    });

    const refreshToken = jwt.sign({ id: user.id, tokenUse: 'refresh', family }, env.JWT_SECRET, {
      algorithm: 'HS256',
      jwtid: crypto.randomUUID(),
      expiresIn: env.JWT_REFRESH_EXPIRY as jwt.SignOptions['expiresIn'],
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: env.JWT_ACCESS_EXPIRY,
    };
  }

  /**
   * Starts a session. Only a hash of the refresh token is stored, so a database
   * leak does not hand out usable credentials.
   */
  private async startSession(user: IUser): Promise<AuthTokens> {
    const refreshTokenFamily = crypto.randomUUID();
    const tokens = this.generateTokens(user, refreshTokenFamily);
    await this.userRepository.update(user.id, {
      refreshToken: sha256(tokens.refreshToken),
      refreshTokenFamily,
    });
    return tokens;
  }

  /**
   * Formats standard auth response payload.
   */
  private formatAuthResponse(user: IUser, tokens: AuthTokens): AuthResponse {
    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        isEmailVerified: user.isEmailVerified,
      },
      tokens,
    };
  }

  /**
   * Register a new user account.
   */
  async register(dto: RegisterDTO): Promise<AuthResponse> {
    const existing = await this.userRepository.findByEmail(dto.email);
    if (existing) {
      throw new ConflictError('A user with this email already exists');
    }

    const user = await this.userRepository.create({
      email: dto.email,
      password: dto.password,
      firstName: dto.firstName,
      lastName: dto.lastName,
      role: UserRole.CUSTOMER,
    });

    const tokens = await this.startSession(user);
    this.notifier.welcome(user);

    return this.formatAuthResponse(user, tokens);
  }

  /**
   * Login user with email & password.
   * Enforces 5 failed attempts lockout.
   */
  async login(dto: LoginDTO): Promise<AuthResponse> {
    const user = await this.userRepository.findByEmail(dto.email);
    if (!user) {
      await bcrypt.compare(dto.password, PLACEHOLDER_HASH);
      throw new AuthenticationError('Invalid email or password');
    }

    // Check account lockout
    if (user.lockUntil && new Date(user.lockUntil).getTime() > Date.now()) {
      const remainingMinutes = Math.ceil(
        (new Date(user.lockUntil).getTime() - Date.now()) / (60 * 1000),
      );
      throw new AuthenticationError(
        `Account temporarily locked due to too many failed attempts. Try again in ${remainingMinutes} minutes.`,
      );
    }

    const isPasswordValid = user.password
      ? await bcrypt.compare(dto.password, user.password)
      : false;

    if (!isPasswordValid) {
      await this.userRepository.incrementLoginAttempts(user.id);
      throw new AuthenticationError('Invalid email or password');
    }

    // Reveal the account state only to someone who knows the password.
    if (!user.isActive) {
      throw new AuthenticationError('Your account has been deactivated. Please contact support.');
    }

    // Reset login attempts on successful login
    if (user.loginAttempts && user.loginAttempts > 0) {
      await this.userRepository.resetLoginAttempts(user.id);
    }

    const tokens = await this.startSession(user);

    return this.formatAuthResponse(user, tokens);
  }

  /**
   * Exchanges a refresh token for a new pair. Each refresh token works once:
   * presenting one that was already rotated means it was copied, so the whole
   * session is revoked for both holders. The exception is a token that was replaced
   * moments ago, as when two browser tabs refresh together. That request is
   * refused too, but the session goes on.
   */
  async refreshToken(dto: RefreshTokenDTO): Promise<AuthTokens> {
    const { id, family } = this.verifyRefreshToken(dto.refreshToken);
    const user = await this.userRepository.findById(id, 'refreshToken');
    if (!user?.isActive || !user.refreshToken) {
      throw new AuthenticationError(INVALID_REFRESH_TOKEN);
    }

    // Sessions created before tokens were hashed still hold the token itself.
    const stored = user.refreshToken;
    const presented = sha256(dto.refreshToken);
    const isCurrent = stored === presented || stored === dto.refreshToken;
    const nextFamily = family ?? crypto.randomUUID();
    const tokens = this.generateTokens(user, nextFamily);
    const rotated =
      isCurrent &&
      (await this.userRepository.rotateRefreshToken(user.id, stored, {
        refreshToken: sha256(tokens.refreshToken),
        refreshTokenFamily: nextFamily,
        previousRefreshToken: presented,
        refreshTokenRotatedAt: new Date(),
      }));

    if (!rotated) {
      const isJustReplaced =
        user.previousRefreshToken === presented &&
        Date.now() - (user.refreshTokenRotatedAt?.getTime() ?? 0) < REFRESH_RACE_MS;
      // `isCurrent` here means another request rotated the token after this one read it.
      if (family && !isCurrent && !isJustReplaced) {
        logger.warn({ userId: user.id }, 'Superseded refresh token presented');
        await this.userRepository.revokeRefreshTokenFamily(user.id, family);
      }
      throw new AuthenticationError(INVALID_REFRESH_TOKEN);
    }
    return tokens;
  }

  private verifyRefreshToken(token: string): { id: string; family?: string } {
    let decoded: string | jwt.JwtPayload;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
      throw new AuthenticationError(INVALID_REFRESH_TOKEN);
    }
    if (
      typeof decoded === 'string' ||
      typeof decoded.id !== 'string' ||
      (decoded.tokenUse === undefined
        ? decoded.role !== undefined || decoded.email !== undefined
        : decoded.tokenUse !== 'refresh')
    ) {
      throw new AuthenticationError(INVALID_REFRESH_TOKEN);
    }
    return {
      id: decoded.id,
      family: typeof decoded.family === 'string' ? decoded.family : undefined,
    };
  }

  /**
   * Logout user by clearing stored refresh token.
   */
  async logout(userId: string): Promise<void> {
    await this.userRepository.update(userId, { refreshToken: null });
  }

  /**
   * Request password reset token.
   */
  async forgotPassword(dto: ForgotPasswordDTO): Promise<{ message: string }> {
    const user = await this.userRepository.findByEmail(dto.email);
    if (!user) {
      // Return generic success to avoid email enumeration
      return { message: 'If that email is registered, a password reset link has been sent.' };
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = sha256(resetToken);
    const expires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await this.userRepository.update(user.id, {
      passwordResetToken: hashedToken,
      passwordResetExpires: expires,
    });

    // Not awaited: waiting on SMTP would show, by timing, which emails are registered.
    void this.emailService.sendPasswordReset(user.email, resetToken).catch((err: unknown) => {
      logger.error({ err, userId: user.id }, 'Password reset email failed');
    });
    return { message: 'If that email is registered, a password reset link has been sent.' };
  }

  /**
   * Reset password using token.
   */
  async resetPassword(dto: ResetPasswordDTO): Promise<void> {
    const hashedToken = sha256(dto.token);
    const user = await this.userRepository.findByResetToken(hashedToken);

    if (!user) {
      throw new ValidationError('Password reset token is invalid or has expired');
    }

    await this.userRepository.update(user.id, {
      password: dto.password,
      passwordResetToken: null,
      passwordResetExpires: null,
      refreshToken: null, // Revoke active sessions
      loginAttempts: 0,
      lockUntil: null,
    });
  }

  /**
   * Change password for logged-in user.
   */
  async changePassword(userId: string, dto: ChangePasswordDTO): Promise<void> {
    const user = await this.userRepository.findById(userId, 'password');
    if (!user) {
      throw new NotFoundError('User');
    }

    const isValid = user.password
      ? await bcrypt.compare(dto.currentPassword, user.password)
      : false;

    if (!isValid) {
      throw new AuthenticationError('Current password is incorrect');
    }

    await this.userRepository.update(userId, {
      password: dto.newPassword,
      refreshToken: null, // Revoke old sessions
    });
  }
}
