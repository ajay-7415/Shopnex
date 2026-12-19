import { inject, injectable } from 'tsyringe';
import { IJobQueue } from '../interfaces/IJobQueue';
import { JOB_TYPES } from '../jobs/jobTypes';

/**
 * Single entry point for customer notifications. Services call these methods
 * instead of the email provider, so a slow or failing mail server never fails
 * a checkout, and every message is retried until it is delivered.
 *
 * Called inside a database transaction, the job is saved atomically with the
 * order or user change it describes.
 */
@injectable()
export class NotificationService {
  constructor(@inject('IJobQueue') private readonly queue: IJobQueue) {}

  async welcome(userId: string): Promise<void> {
    await this.queue.enqueue(
      JOB_TYPES.WELCOME_EMAIL,
      { userId },
      { dedupeKey: `welcome:${userId}` },
    );
  }

  async orderPlaced(orderId: string): Promise<void> {
    await this.queue.enqueue(
      JOB_TYPES.ORDER_CONFIRMATION_EMAIL,
      { orderId },
      { dedupeKey: `order-confirmation:${orderId}` },
    );
  }

  async orderStatusChanged(orderId: string, status: string): Promise<void> {
    await this.queue.enqueue(
      JOB_TYPES.ORDER_STATUS_EMAIL,
      { orderId, status },
      { dedupeKey: `order-status:${orderId}:${status}` },
    );
  }

  async verifyEmail(userId: string, verificationToken: string): Promise<void> {
    await this.queue.enqueue(
      JOB_TYPES.EMAIL_VERIFICATION_EMAIL,
      { userId, verificationToken },
      { maxAttempts: 3 },
    );
  }

  async returnStatusChanged(returnId: string, status: string): Promise<void> {
    await this.queue.enqueue(
      JOB_TYPES.RETURN_STATUS_EMAIL,
      { returnId, status },
      { dedupeKey: `return-status:${returnId}:${status}` },
    );
  }

  async passwordReset(email: string, resetToken: string): Promise<void> {
    // Reset links expire, so give up sooner than for other mail.
    await this.queue.enqueue(
      JOB_TYPES.PASSWORD_RESET_EMAIL,
      { email, resetToken },
      { maxAttempts: 3 },
    );
  }
}
