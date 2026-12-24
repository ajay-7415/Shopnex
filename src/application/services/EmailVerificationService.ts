import crypto from 'crypto';
import { inject, injectable } from 'tsyringe';
import { IUserRepository } from '../interfaces/IUserRepository';
import { VerifyEmailDTO } from '../dtos/auth.dto';
import { NotFoundError, ValidationError } from '../../shared/errors';
import { NotificationService } from './NotificationService';

/**
 * Confirms that a customer owns their email address.
 * Only the SHA-256 hash of each link token is stored; the plain token lives in the email.
 */
@injectable()
export class EmailVerificationService {
  /** How long an email verification link stays valid. */
  static readonly TTL_MS = 24 * 60 * 60 * 1000;

  constructor(
    @inject('UserRepository') private readonly userRepository: IUserRepository,
    @inject(NotificationService)
    private readonly notifications: Pick<NotificationService, 'welcome' | 'verifyEmail'>,
  ) {}

  static hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /** Queues the email with the confirmation link. */
  async issue(userId: string): Promise<void> {
    await this.notifications.verifyEmail(userId);
  }

  /**
   * Creates the token for a link and stores only its hash. Any earlier link stops working.
   * Called while the email is being sent, so the plain token is never stored in the job queue.
   */
  async createLinkToken(userId: string): Promise<string> {
    const token = crypto.randomBytes(32).toString('hex');
    await this.userRepository.update(userId, {
      emailVerificationToken: EmailVerificationService.hashToken(token),
      emailVerificationExpires: new Date(Date.now() + EmailVerificationService.TTL_MS),
    });
    return token;
  }

  /** Confirms the address behind a verification link and queues the welcome email. */
  async verify(dto: VerifyEmailDTO): Promise<{ email: string }> {
    const user = await this.userRepository.findByEmailVerificationToken(
      EmailVerificationService.hashToken(dto.token),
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

  /** Sends a new link to a signed-in user who has not confirmed yet. */
  async resend(userId: string): Promise<void> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User');
    }
    if (user.isEmailVerified) {
      throw new ValidationError('Email address is already verified');
    }
    await this.issue(user.id);
  }
}
