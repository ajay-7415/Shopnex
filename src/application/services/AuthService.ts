import { injectable, inject } from 'tsyringe';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { ILoginAttemptStore } from '../interfaces/ILoginAttemptStore';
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
import { IUser } from '../../domain/entities/User';
import { UserRole } from '../../domain/enums/UserRole';
import { CONSTANTS } from '../../config/constants';
import { NotificationService } from './NotificationService';
import { SessionService } from './SessionService';
import { EmailVerificationService } from './EmailVerificationService';
import { SessionContext } from '../../domain/entities/Session';

/**
 * Compared against when an account has no password to check, so unknown emails
 * take as long to reject as wrong passwords. It is the hash of a random value.
 */
const PLACEHOLDER_HASH = '$2b$12$MGRfe3MqFpWLXWVLELljnOticI8DrlouwD7nFNHBD.HCVuI6CmVQ6';

const { MAX_ATTEMPTS, LOCK_MS } = CONSTANTS.LOGIN_LOCKOUT;

/** Mentions the pause every time, because saying it only during one would give the account away. */
const LOGIN_FAILED = `Invalid email or password. Sign-in pauses for ${LOCK_MS / 60_000} minutes after ${MAX_ATTEMPTS} failed attempts.`;

const sha256 = (value: string): string => crypto.createHash('sha256').update(value).digest('hex');

@injectable()
export class AuthService {
  constructor(
    @inject('UserRepository') private readonly userRepository: IUserRepository,
    @inject(NotificationService)
    private readonly notifications: Pick<NotificationService, 'passwordReset'>,
    @inject(EmailVerificationService)
    private readonly emailVerification: Pick<EmailVerificationService, 'issue'>,
    @inject(SessionService)
    private readonly sessions: Pick<
      SessionService,
      'start' | 'decodeRefresh' | 'rotate' | 'end' | 'endAll'
    >,
    @inject('ILoginAttemptStore') private readonly loginAttempts: ILoginAttemptStore,
  ) {}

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
  async register(dto: RegisterDTO, context: SessionContext = {}): Promise<AuthResponse> {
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

    const tokens = await this.sessions.start(user, context);
    // The welcome email follows once the address is confirmed.
    await this.emailVerification.issue(user.id);

    return this.formatAuthResponse(user, tokens);
  }

  /**
   * Login user with email & password.
   * Pauses after too many failed attempts; see ILoginAttemptStore.
   */
  async login(dto: LoginDTO, context: SessionContext = {}): Promise<AuthResponse> {
    const [user, isAllowed] = await Promise.all([
      this.userRepository.findByEmail(dto.email),
      this.loginAttempts.reserve(dto.email, context.ip),
    ]);

    // An unknown email, too many attempts and a wrong password take as long to check and get the
    // same answer. Otherwise anyone could tell which emails are registered.
    if (!user?.password || !isAllowed) {
      await bcrypt.compare(dto.password, PLACEHOLDER_HASH);
      throw new AuthenticationError(LOGIN_FAILED);
    }
    if (!(await bcrypt.compare(dto.password, user.password))) {
      throw new AuthenticationError(LOGIN_FAILED);
    }
    await this.loginAttempts.succeed(dto.email, context.ip);

    // Reveal the account state only to someone who knows the password.
    if (!user.isActive) {
      throw new AuthenticationError('Your account has been deactivated. Please contact support.');
    }

    const tokens = await this.sessions.start(user, context);

    return this.formatAuthResponse(user, tokens);
  }

  /**
   * Exchanges a refresh token for a new pair. Each refresh token works once.
   */
  async refreshToken(dto: RefreshTokenDTO, context: SessionContext = {}): Promise<AuthTokens> {
    const claims = this.sessions.decodeRefresh(dto.refreshToken);
    const userId = claims?.id ?? this.legacyUserId(dto.refreshToken);
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new AuthenticationError('Invalid or expired refresh token');
    }
    if (!user.isActive) {
      throw new AuthenticationError('Account is deactivated');
    }

    if (claims) {
      return this.sessions.rotate(claims, dto.refreshToken, user, context);
    }

    // Tokens issued before device sessions existed: accept the one stored on
    // the user once, then move the device onto a session.
    if (!(await this.userRepository.consumeRefreshToken(user.id, dto.refreshToken))) {
      throw new AuthenticationError('Invalid or expired refresh token');
    }
    return this.sessions.start(user, context);
  }

  private legacyUserId(refreshToken: string): string {
    const decoded = jwt.decode(refreshToken);
    if (!decoded || typeof decoded === 'string' || typeof decoded.id !== 'string') {
      throw new AuthenticationError('Invalid or expired refresh token');
    }
    return decoded.id;
  }

  /**
   * Signs out the current device, or every device when no session is known.
   */
  async logout(userId: string, sessionId?: string): Promise<void> {
    if (sessionId) {
      await this.sessions.end(sessionId, 'logout');
    } else {
      await this.sessions.endAll(userId, 'logout_all');
    }
    await this.userRepository.update(userId, { refreshToken: null });
  }

  /** Signs out every device of the user. */
  async logoutAll(userId: string): Promise<number> {
    await this.userRepository.update(userId, { refreshToken: null });
    return this.sessions.endAll(userId, 'logout_all');
  }

  /**
   * Queues a password reset email. The account is only looked up when the email is sent,
   * so neither the answer nor its timing shows whether the address is registered.
   */
  async forgotPassword(dto: ForgotPasswordDTO): Promise<{ message: string }> {
    await this.notifications.passwordReset(dto.email);
    return { message: 'If that email is registered, a password reset link has been sent.' };
  }

  /**
   * Creates the token for a reset link and stores only its hash. Any earlier link stops working.
   * Called while the email is being sent, so the plain token is never stored in the job queue.
   */
  async createPasswordResetToken(email: string): Promise<string | null> {
    const user = await this.userRepository.findByEmail(email);
    if (!user) return null;

    const resetToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = sha256(resetToken);
    const expires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await this.userRepository.update(user.id, {
      passwordResetToken: hashedToken,
      passwordResetExpires: expires,
    });

    return resetToken;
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
      refreshToken: null,
    });
    await this.loginAttempts.clear(user.email);
    // A reset means the password may have leaked: sign every device out.
    await this.sessions.endAll(user.id, 'password_changed');
  }

  /**
   * Change password for logged-in user.
   */
  async changePassword(
    userId: string,
    dto: ChangePasswordDTO,
    currentSessionId?: string,
  ): Promise<void> {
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
      refreshToken: null,
      // A reset link that is still in a mailbox must not undo this change.
      passwordResetToken: null,
      passwordResetExpires: null,
    });
    // Keep the device that made the change signed in; sign out the rest.
    await this.sessions.endAll(userId, 'password_changed', currentSessionId);
  }
}
