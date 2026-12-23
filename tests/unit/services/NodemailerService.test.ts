import 'reflect-metadata';
import { NodemailerService } from '../../../src/infrastructure/email/NodemailerService';
import { container } from '../../../src/container';
import { logger } from '../../../src/shared/logger/Logger';
import { OrderEmailData } from '../../../src/application/interfaces/IEmailService';

describe('NodemailerService (Unit Tests)', () => {
  let emailService: NodemailerService;

  const mockOrderData: OrderEmailData = {
    orderNumber: 'ORD-2026-9999',
    customerName: 'Alice Smith',
    customerEmail: 'alice@example.com',
    items: [
      {
        productName: 'Ergonomic Desk Chair',
        quantity: 2,
        unitPrice: 150.0,
        total: 300.0,
      },
    ],
    subtotal: 300.0,
    tax: 24.0,
    shippingFee: 15.0,
    discountAmount: 10.0,
    totalAmount: 329.0,
    shippingAddress: {
      street: '123 Market St',
      city: 'San Francisco',
      state: 'CA',
      postalCode: '94105',
      country: 'USA',
    },
  };

  beforeEach(() => {
    emailService = new NodemailerService();
  });

  it('is shared across requests so SMTP is not set up for every login', () => {
    expect(container.resolve('IEmailService')).toBe(container.resolve('IEmailService'));
  });

  it('keeps recipient addresses out of the logs', async () => {
    const info = jest.spyOn(logger, 'info');

    await emailService.sendWelcomeEmail('alice@example.com', 'Alice');

    expect(info).toHaveBeenCalledWith(
      expect.objectContaining({ messageId: expect.any(String) }),
      'Email sent',
    );
    expect(JSON.stringify(info.mock.calls)).not.toContain('alice@example.com');
  });

  describe('sendEmail', () => {
    it('should dispatch an email using offline transport and return true', async () => {
      const result = await emailService.sendEmail({
        to: 'test@example.com',
        subject: 'Unit Test Email',
        html: '<p>Test content</p>',
      });

      expect(result).toBe(true);
    });
  });

  describe('sendWelcomeEmail', () => {
    it('should render welcome template and dispatch email', async () => {
      const result = await emailService.sendWelcomeEmail('alice@example.com', 'Alice');

      expect(result).toBe(true);
    });
  });

  describe('sendOrderConfirmation', () => {
    it('should render order confirmation template with itemized details', async () => {
      const result = await emailService.sendOrderConfirmation(mockOrderData);

      expect(result).toBe(true);
    });
  });

  describe('sendOrderStatusUpdate', () => {
    it('should render order status update and send email', async () => {
      const result = await emailService.sendOrderStatusUpdate(
        'alice@example.com',
        'Alice',
        'ORD-2026-9999',
        'shipped',
      );

      expect(result).toBe(true);
    });
  });

  describe('sendPasswordReset', () => {
    it('should render password reset email with token', async () => {
      const result = await emailService.sendPasswordReset(
        'alice@example.com',
        'secure-reset-token-xyz',
      );

      expect(result).toBe(true);
    });
  });

  describe('sendEmailVerification', () => {
    it('sends the confirmation link with the escaped name', async () => {
      const send = jest.spyOn(emailService, 'sendEmail');
      const result = await emailService.sendEmailVerification(
        'alice@example.com',
        'Alice <b>',
        'abc123',
      );

      expect(result).toBe(true);
      const [options] = send.mock.calls[0];
      expect(options.to).toBe('alice@example.com');
      expect(options.html).toContain('/verify-email?token=abc123');
      expect(options.html).toContain('Alice &lt;b&gt;');
      expect(options.html).not.toContain('Alice <b>');
    });
  });

  describe('sendReturnStatusUpdate', () => {
    it('renders the status message, amounts and an escaped note', async () => {
      const send = jest.spyOn(emailService, 'sendEmail');
      await emailService.sendReturnStatusUpdate({
        customerEmail: 'alice@example.com',
        customerName: 'Alice',
        returnNumber: 'RMA-9',
        orderNumber: 'ORD-9',
        status: 'APPROVED',
        refundAmount: 12.5,
        note: '<script>x</script>',
      });

      const [options] = send.mock.calls[0];
      expect(options.subject).toContain('RMA-9');
      expect(options.html).toContain('Your return is approved');
      expect(options.html).toContain('12.50');
      expect(options.html).not.toContain('<script>');
    });
  });
});
