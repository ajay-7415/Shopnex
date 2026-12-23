import nodemailer, { type Transporter } from 'nodemailer';
import { injectable } from 'tsyringe';
import { env } from '../../config/env';
import {
  IEmailService,
  SendEmailOptions,
  OrderEmailData,
} from '../../application/interfaces/IEmailService';
import {
  renderWelcomeTemplate,
  renderOrderConfirmationTemplate,
  renderOrderStatusTemplate,
  renderPasswordResetTemplate,
} from './emailTemplates';
import { logger } from '../../shared/logger/Logger';

/** Fail well before nodemailer's defaults of up to ten minutes. */
const SMTP_TIMEOUT_MS = 10_000;

@injectable()
export class NodemailerService implements IEmailService {
  private transporter: Transporter;
  private readonly fromAddress: string;

  constructor() {
    this.fromAddress = env.EMAIL_FROM;
    const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASS: pass } = env;

    if (host && user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        auth: { user, pass },
        connectionTimeout: SMTP_TIMEOUT_MS,
        greetingTimeout: SMTP_TIMEOUT_MS,
        socketTimeout: SMTP_TIMEOUT_MS,
      });
      logger.info('NodemailerService initialized with SMTP transport');
    } else {
      // Offline fallback transport for tests and local development
      this.transporter = nodemailer.createTransport({
        jsonTransport: true,
      });
      if (env.NODE_ENV === 'production') {
        logger.error('SMTP credentials are missing: password reset emails will not be delivered');
      } else {
        logger.info('NodemailerService initialized in offline mock mode');
      }
    }
  }

  async sendEmail(options: SendEmailOptions): Promise<boolean> {
    try {
      const info = await this.transporter.sendMail({
        from: this.fromAddress,
        to: options.to,
        subject: options.subject,
        html: options.html,
        text: options.text || options.subject,
      });

      logger.info({ subject: options.subject, messageId: info.messageId }, 'Email sent');
      return Boolean(info);
    } catch (err) {
      logger.error({ err, subject: options.subject }, 'Failed to send email');
      return false;
    }
  }

  async sendWelcomeEmail(email: string, name: string): Promise<boolean> {
    const html = renderWelcomeTemplate(name);
    return this.sendEmail({
      to: email,
      subject: 'Welcome to Shopnex!',
      html,
    });
  }

  async sendOrderConfirmation(data: OrderEmailData): Promise<boolean> {
    const html = renderOrderConfirmationTemplate(data);
    return this.sendEmail({
      to: data.customerEmail,
      subject: `Order Confirmation #${data.orderNumber}`,
      html,
    });
  }

  async sendOrderStatusUpdate(
    email: string,
    name: string,
    orderNumber: string,
    newStatus: string,
  ): Promise<boolean> {
    const html = renderOrderStatusTemplate(name, orderNumber, newStatus);
    return this.sendEmail({
      to: email,
      subject: `Your Shopnex Order #${orderNumber} is now ${newStatus}`,
      html,
    });
  }

  async sendPasswordReset(email: string, resetToken: string): Promise<boolean> {
    const frontendUrl = env.FRONTEND_URL ?? env.APP_URL;
    const resetUrl = `${frontendUrl}/reset-password?token=${resetToken}`;
    const html = renderPasswordResetTemplate(resetUrl);
    return this.sendEmail({
      to: email,
      subject: 'Password Reset Request - Shopnex',
      html,
    });
  }
}
