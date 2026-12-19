import nodemailer, { type Transporter } from 'nodemailer';
import { injectable } from 'tsyringe';
import { env } from '../../config/env';
import {
  IEmailService,
  SendEmailOptions,
  OrderEmailData,
  ReturnEmailData,
} from '../../application/interfaces/IEmailService';
import {
  renderWelcomeTemplate,
  renderOrderConfirmationTemplate,
  renderOrderStatusTemplate,
  renderPasswordResetTemplate,
  renderEmailVerificationTemplate,
  renderReturnStatusTemplate,
} from './emailTemplates';
import { logger } from '../../shared/logger/Logger';

@injectable()
export class NodemailerService implements IEmailService {
  private transporter: Transporter;
  private readonly fromAddress: string;

  constructor() {
    this.fromAddress = process.env.EMAIL_FROM || 'Shopnex Store <noreply@shopnex.store>';

    const host = process.env.SMTP_HOST;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (host && user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port: parseInt(process.env.SMTP_PORT || '587', 10),
        secure: env.SMTP_SECURE,
        auth: { user, pass },
      });
      logger.info('NodemailerService initialized with SMTP transport');
    } else {
      // Offline fallback transport for tests and local development
      this.transporter = nodemailer.createTransport({
        jsonTransport: true,
      });
      logger.info('NodemailerService initialized in offline mock mode');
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

      logger.info(`Email sent successfully to ${options.to} [Subject: "${options.subject}"]`);
      return Boolean(info);
    } catch (err: any) {
      logger.error(`Failed to send email to ${options.to}: ${err.message}`);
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

  async sendEmailVerification(
    email: string,
    name: string,
    verificationToken: string,
  ): Promise<boolean> {
    const frontendUrl = env.FRONTEND_URL ?? env.APP_URL;
    const verifyUrl = `${frontendUrl}/verify-email?token=${encodeURIComponent(verificationToken)}`;
    return this.sendEmail({
      to: email,
      subject: 'Confirm your email - Shopnex',
      html: renderEmailVerificationTemplate(name, verifyUrl),
    });
  }

  async sendReturnStatusUpdate(data: ReturnEmailData): Promise<boolean> {
    return this.sendEmail({
      to: data.customerEmail,
      subject: `Return ${data.returnNumber}: ${data.status.toLowerCase()} - Shopnex`,
      html: renderReturnStatusTemplate(data),
    });
  }
}
