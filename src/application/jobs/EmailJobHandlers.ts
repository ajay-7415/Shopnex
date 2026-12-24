import { inject, injectable } from 'tsyringe';
import { IEmailService, OrderEmailData } from '../interfaces/IEmailService';
import { IUserRepository } from '../interfaces/IUserRepository';
import { IOrderRepository } from '../interfaces/IOrderRepository';
import { IReturnRepository } from '../interfaces/IReturnRepository';
import { AuthService } from '../services/AuthService';
import { EmailVerificationService } from '../services/EmailVerificationService';
import { IOrder } from '../../domain/entities/Order';
import { IUser } from '../../domain/entities/User';
import { JOB_TYPES, JobPayloads, PermanentJobError } from './jobTypes';
import type { JobWorker } from './JobWorker';

/**
 * Turns queued email jobs into sends. Each handler loads the current user and
 * order, so a delayed retry never sends stale details. A send that reports
 * failure throws, so the worker retries it with backoff.
 */
@injectable()
export class EmailJobHandlers {
  constructor(
    @inject('IEmailService') private readonly email: IEmailService,
    @inject('IUserRepository') private readonly users: Pick<IUserRepository, 'findById'>,
    @inject('IOrderRepository') private readonly orders: Pick<IOrderRepository, 'findById'>,
    @inject('IReturnRepository') private readonly returns: Pick<IReturnRepository, 'findById'>,
    @inject(AuthService) private readonly auth: Pick<AuthService, 'createPasswordResetToken'>,
    @inject(EmailVerificationService)
    private readonly verification: Pick<EmailVerificationService, 'createLinkToken'>,
  ) {}

  registerOn(worker: JobWorker): JobWorker {
    return worker
      .register(JOB_TYPES.WELCOME_EMAIL, (payload) => this.welcome(payload))
      .register(JOB_TYPES.ORDER_CONFIRMATION_EMAIL, (payload) => this.orderConfirmation(payload))
      .register(JOB_TYPES.ORDER_STATUS_EMAIL, (payload) => this.orderStatus(payload))
      .register(JOB_TYPES.PASSWORD_RESET_EMAIL, (payload) => this.passwordReset(payload))
      .register(JOB_TYPES.EMAIL_VERIFICATION_EMAIL, (payload) => this.emailVerification(payload))
      .register(JOB_TYPES.RETURN_STATUS_EMAIL, (payload) => this.returnStatus(payload));
  }

  async welcome({ userId }: JobPayloads[typeof JOB_TYPES.WELCOME_EMAIL]): Promise<void> {
    const user = await this.requireUser(userId);
    this.assertSent(await this.email.sendWelcomeEmail(user.email, this.fullName(user)));
  }

  async orderConfirmation({
    orderId,
  }: JobPayloads[typeof JOB_TYPES.ORDER_CONFIRMATION_EMAIL]): Promise<void> {
    const order = await this.requireOrder(orderId);
    const user = await this.requireUser(order.userId);
    this.assertSent(await this.email.sendOrderConfirmation(this.toOrderEmail(order, user)));
  }

  async orderStatus({
    orderId,
    status,
  }: JobPayloads[typeof JOB_TYPES.ORDER_STATUS_EMAIL]): Promise<void> {
    const order = await this.requireOrder(orderId);
    const user = await this.requireUser(order.userId);
    this.assertSent(
      await this.email.sendOrderStatusUpdate(
        user.email,
        this.fullName(user),
        order.orderNumber,
        status,
      ),
    );
  }

  async passwordReset({
    email,
  }: JobPayloads[typeof JOB_TYPES.PASSWORD_RESET_EMAIL]): Promise<void> {
    const resetToken = await this.auth.createPasswordResetToken(email);
    // Anyone may ask for a reset of any address, so an unknown one is not a failure.
    if (!resetToken) return;
    this.assertSent(await this.email.sendPasswordReset(email, resetToken));
  }

  async emailVerification({
    userId,
  }: JobPayloads[typeof JOB_TYPES.EMAIL_VERIFICATION_EMAIL]): Promise<void> {
    const user = await this.requireUser(userId);
    // Nothing to do if the customer verified through an earlier email.
    if (user.isEmailVerified) return;
    const verificationToken = await this.verification.createLinkToken(user.id);
    this.assertSent(
      await this.email.sendEmailVerification(user.email, this.fullName(user), verificationToken),
    );
  }

  async returnStatus({
    returnId,
    status,
  }: JobPayloads[typeof JOB_TYPES.RETURN_STATUS_EMAIL]): Promise<void> {
    const request = await this.returns.findById(returnId);
    if (!request) throw new PermanentJobError(`Return ${returnId} no longer exists`);
    const user = await this.requireUser(request.userId);
    const change = [...request.statusHistory].reverse().find((entry) => entry.status === status);
    this.assertSent(
      await this.email.sendReturnStatusUpdate({
        customerEmail: user.email,
        customerName: this.fullName(user),
        returnNumber: request.returnNumber,
        orderNumber: request.orderNumber,
        status,
        refundAmount: request.refundAmount,
        note: change?.note ?? null,
      }),
    );
  }

  private async requireUser(userId: string): Promise<IUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new PermanentJobError(`User ${userId} no longer exists`);
    return user;
  }

  private async requireOrder(orderId: string): Promise<IOrder> {
    const order = await this.orders.findById(orderId);
    if (!order) throw new PermanentJobError(`Order ${orderId} no longer exists`);
    return order;
  }

  private assertSent(sent: boolean): void {
    if (!sent) throw new Error('Email provider did not accept the message');
  }

  private fullName(user: IUser): string {
    return `${user.firstName} ${user.lastName}`.trim();
  }

  private toOrderEmail(order: IOrder, user: IUser): OrderEmailData {
    const address = order.shippingAddress;
    return {
      orderNumber: order.orderNumber,
      customerName: this.fullName(user),
      customerEmail: user.email,
      items: order.items.map((item) => ({
        productName: item.name,
        quantity: item.quantity,
        unitPrice: item.price,
        total: item.itemTotal,
      })),
      subtotal: order.subtotal,
      tax: order.tax,
      shippingFee: order.shippingFee,
      discountAmount: order.discount,
      totalAmount: order.totalAmount,
      shippingAddress: {
        street: [address.addressLine1, address.addressLine2].filter(Boolean).join(', '),
        city: address.city,
        state: address.state,
        postalCode: address.postalCode,
        country: address.country,
      },
    };
  }
}
