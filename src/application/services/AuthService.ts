import { injectable, inject } from 'tsyringe';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { IUserRepository } from '../interfaces/IUserRepository';
import {
  RegisterDTO,
  LoginDTO,
  RefreshTokenDTO,
  ForgotPasswordDTO,
  ResetPasswordDTO,
  ChangePasswordDTO,
  VerifyEmailDTO,
  AuthResponse,
  AuthTokens,
} from '../dtos/auth.dto';
import {
  ConflictError,
  AuthenticationError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors';
import { env } from '../../config/env';
import { IUser } from '../../domain/entities/User';
import { UserRole } from '../../domain/enums/UserRole';
import { NotificationService } from './NotificationService';

@injectable()
export class AuthService {
  constructor(
    @inject('UserRepository') private readonly userRepository: IUserRepository,
    @inject(NotificationService)
    private readonly notifications: Pick<
      NotificationService,
      'passwordReset' | 'welcome' | 'verifyEmail'
    >,
  ) {}

  /** How long an email verification link stays valid. */
  static readonly EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

  private static hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /**
   * Creates a fresh verification token, stores only its hash, and queues the
   * email that carries the plain token. Any earlier link stops working.
   */
  private async issueEmailVerification(userId: string): Promise<void> {
    const token = crypto.randomBytes(32).toString('hex');
    await this.userRepository.update(userId, {
      emailVerificationToken: AuthService.hashToken(token),
      emailVerificationExpires: new Date(Date.now() + AuthService.EMAIL_VERIFICATION_TTL_MS),
    });
    await this.notifications.verifyEmail(userId, token);
  }

  /**
   * Generates Access Token and Refresh Token for a user.
   */
  private generateTokens(user: IUser): AuthTokens {
    const payload = {
      id: user.id,
      email: user.email,
      role: user.role,
    };

    const accessToken = jwt.sign({ ...payload, tokenUse: 'access' }, env.JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: env.JWT_ACCESS_EXPIRY as jwt.SignOptions['expiresIn'],
    });

    const refreshToken = jwt.sign({ id: user.id, tokenUse: 'refresh' }, env.JWT_SECRET, {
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

    const tokens = this.generateTokens(user);

    // Save refresh token
    await this.userRepository.update(user.id, { refreshToken: tokens.refreshToken });
    // The welcome email follows once the address is confirmed.
    await this.issueEmailVerification(user.id);

    return this.formatAuthResponse(user, tokens);
  }

  /**
   * Login user with email & password.
   * Enforces 5 failed attempts lockout.
   */
  async login(dto: LoginDTO): Promise<AuthResponse> {
    const user = await this.userRepository.findByEmail(dto.email);
    if (!user) {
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

    if (!user.isActive) {
      throw new AuthenticationError('Your account has been deactivated. Please contact support.');
    }

    const isPasswordValid = user.password
      ? await bcrypt.compare(dto.password, user.password)
      : false;

    if (!isPasswordValid) {
      await this.userRepository.incrementLoginAttempts(user.id);
      throw new AuthenticationError('Invalid email or password');
    }

    // Reset login attempts on successful login
    if (user.loginAttempts && user.loginAttempts > 0) {
      await this.userRepository.resetLoginAttempts(user.id);
    }

    const tokens = this.generateTokens(user);

    // Rotate refresh token
    await this.userRepository.update(user.id, { refreshToken: tokens.refreshToken });

    return this.formatAuthResponse(user, tokens);
  }

  /**
   * Refresh JWT access token with token rotation.
   */
  async refreshToken(dto: RefreshTokenDTO): Promise<AuthTokens> {
    try {
      const decoded = jwt.verify(dto.refreshToken, env.JWT_SECRET, { algorithms: ['HS256'] });
      if (
        typeof decoded === 'string' ||
        typeof decoded.id !== 'string' ||
        (decoded.tokenUse === undefined
          ? decoded.role !== undefined || decoded.email !== undefined
          : decoded.tokenUse !== 'refresh')
      ) {
        throw new AuthenticationError('Invalid or expired refresh token');
      }
      const user = await this.userRepository.findById(decoded.id, 'refreshToken');

      if (!user || user.refreshToken !== dto.refreshToken) {
        throw new AuthenticationError('Invalid or expired refresh token');
      }

      if (!user.isActive) {
        throw new AuthenticationError('Account is deactivated');
      }

      // Generate new token pair
      const tokens = this.generateTokens(user);

      // Rotate token in database
      await this.userRepository.update(user.id, { refreshToken: tokens.refreshToken });

      return tokens;
    } catch {
      throw new AuthenticationError('Invalid or expired refresh token');
    }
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
    const hashedToken = crypto.createHash('sha256').update(resetToken).digest('hex');
    const expires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await this.userRepository.update(user.id, {
      passwordResetToken: hashedToken,
      passwordResetExpires: expires,
    });

    await this.notifications.passwordReset(user.email, resetToken);
    return { message: 'If that email is registered, a password reset link has been sent.' };
  }

  /**
   * Reset password using token.
   */
  async resetPassword(dto: ResetPasswordDTO): Promise<void> {
    const hashedToken = crypto.createHash('sha256').update(dto.token).digest('hex');
    const user = await this.userRepository.findByResetToken(hashedToken);

    if (!user) {
      throw new ValidationError('Password reset token is invalid or has expired');
    }

    await this.userRepository.update(user.id, {
      password: dto.password,
      passwordResetToken: null,
      passwordResetExpires: null,
      refreshToken: null, // Revoke active sessions
    });
  }

  /**
   * Confirms the email address behind a verification link.
   */
  async verifyEmail(dto: VerifyEmailDTO): Promise<{ email: string }> {
    const user = await this.userRepository.findByEmailVerificationToken(
      AuthService.hashToken(dto.token),
    );
    if (!user) {
      throw new ValidationError('Email verification link is invalid or has expired');
    }

    await this.userRepository.update(user.id, {
      isEmailVerified: true,
      emailVerificationToken: null,
      emailVerificationExpires: null,
    });
    await this.notifications.welcome(user.id);
    return { email: user.email };
  }

  /**
   * Sends a new verification link to a signed-in user who has not confirmed yet.
   */
  async resendEmailVerification(userId: string): Promise<void> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User');
    }
    if (user.isEmailVerified) {
      throw new ValidationError('Email address is already verified');
    }
    await this.issueEmailVerification(user.id);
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
