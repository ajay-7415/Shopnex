import { EmailJobHandlers } from '../../../src/application/jobs/EmailJobHandlers';
import { JobWorker } from '../../../src/application/jobs/JobWorker';
import { JOB_TYPES, PermanentJobError } from '../../../src/application/jobs/jobTypes';
import { NotificationService } from '../../../src/application/services/NotificationService';
import { InMemoryJobStore } from '../../../src/infrastructure/jobs/InMemoryJobStore';
import { JobStatus } from '../../../src/domain/entities/Job';

const user = {
  id: 'u1',
  email: 'asha@example.com',
  firstName: 'Asha',
  lastName: 'Rao',
} as never;

const order = {
  id: 'o1',
  orderNumber: 'ORD-1',
  userId: 'u1',
  items: [{ productId: 'p1', name: 'Mug', sku: 'M', price: 5, quantity: 2, itemTotal: 10 }],
  shippingAddress: {
    fullName: 'Asha Rao',
    phone: '1',
    addressLine1: '1 Main St',
    addressLine2: 'Flat 2',
    city: 'Pune',
    state: 'MH',
    postalCode: '411001',
    country: 'IN',
  },
  subtotal: 10,
  discount: 1,
  shippingFee: 0,
  tax: 0.72,
  totalAmount: 9.72,
} as never;

describe('EmailJobHandlers', () => {
  let email: Record<string, jest.Mock>;
  let users: { findById: jest.Mock };
  let orders: { findById: jest.Mock };
  let returns: { findById: jest.Mock };
  let auth: { createPasswordResetToken: jest.Mock };
  let emailVerification: { createLinkToken: jest.Mock };
  let handlers: EmailJobHandlers;

  beforeEach(() => {
    email = {
      sendEmail: jest.fn().mockResolvedValue(true),
      sendWelcomeEmail: jest.fn().mockResolvedValue(true),
      sendOrderConfirmation: jest.fn().mockResolvedValue(true),
      sendOrderStatusUpdate: jest.fn().mockResolvedValue(true),
      sendPasswordReset: jest.fn().mockResolvedValue(true),
      sendEmailVerification: jest.fn().mockResolvedValue(true),
      sendReturnStatusUpdate: jest.fn().mockResolvedValue(true),
    };
    users = { findById: jest.fn().mockResolvedValue(user) };
    orders = { findById: jest.fn().mockResolvedValue(order) };
    returns = { findById: jest.fn() };
    auth = { createPasswordResetToken: jest.fn().mockResolvedValue('reset-token') };
    emailVerification = { createLinkToken: jest.fn().mockResolvedValue('link-token') };
    handlers = new EmailJobHandlers(
      email as never,
      users,
      orders,
      returns,
      auth,
      emailVerification,
    );
  });

  it('sends the welcome email with the full name', async () => {
    await handlers.welcome({ userId: 'u1' });
    expect(email.sendWelcomeEmail).toHaveBeenCalledWith('asha@example.com', 'Asha Rao');
  });

  it('builds the order confirmation from the current order and customer', async () => {
    await handlers.orderConfirmation({ orderId: 'o1' });
    expect(email.sendOrderConfirmation).toHaveBeenCalledWith(
      expect.objectContaining({
        orderNumber: 'ORD-1',
        customerEmail: 'asha@example.com',
        customerName: 'Asha Rao',
        discountAmount: 1,
        totalAmount: 9.72,
        items: [{ productName: 'Mug', quantity: 2, unitPrice: 5, total: 10 }],
        shippingAddress: expect.objectContaining({ street: '1 Main St, Flat 2', city: 'Pune' }),
      }),
    );
  });

  it('sends status updates with the new status', async () => {
    await handlers.orderStatus({ orderId: 'o1', status: 'SHIPPED' });
    expect(email.sendOrderStatusUpdate).toHaveBeenCalledWith(
      'asha@example.com',
      'Asha Rao',
      'ORD-1',
      'SHIPPED',
    );
  });

  it('creates the password reset link while sending it', async () => {
    await handlers.passwordReset({ email: 'a@b.c' });
    expect(auth.createPasswordResetToken).toHaveBeenCalledWith('a@b.c');
    expect(email.sendPasswordReset).toHaveBeenCalledWith('a@b.c', 'reset-token');
  });

  it('finishes quietly when a reset is asked for an unknown address', async () => {
    auth.createPasswordResetToken.mockResolvedValue(null);
    await handlers.passwordReset({ email: 'nobody@b.c' });
    expect(email.sendPasswordReset).not.toHaveBeenCalled();
  });

  it('sends the verification link to an unverified customer', async () => {
    await handlers.emailVerification({ userId: 'u1' });
    expect(emailVerification.createLinkToken).toHaveBeenCalledWith('u1');
    expect(email.sendEmailVerification).toHaveBeenCalledWith(
      'asha@example.com',
      'Asha Rao',
      'link-token',
    );
  });

  it('skips the verification email once the customer is verified', async () => {
    users.findById.mockResolvedValue({ ...(user as object), isEmailVerified: true });
    await handlers.emailVerification({ userId: 'u1' });
    expect(email.sendEmailVerification).not.toHaveBeenCalled();
  });

  it('emails the return status with the note for that step', async () => {
    returns.findById.mockResolvedValue({
      id: 'r1',
      userId: 'u1',
      returnNumber: 'RMA-1',
      orderNumber: 'ORD-1',
      refundAmount: 18,
      statusHistory: [
        { status: 'REQUESTED', note: null },
        { status: 'REJECTED', note: 'Outside the return window' },
      ],
    });

    await handlers.returnStatus({ returnId: 'r1', status: 'REJECTED' });

    expect(email.sendReturnStatusUpdate).toHaveBeenCalledWith({
      customerEmail: 'asha@example.com',
      customerName: 'Asha Rao',
      returnNumber: 'RMA-1',
      orderNumber: 'ORD-1',
      status: 'REJECTED',
      refundAmount: 18,
      note: 'Outside the return window',
    });
  });

  it('fails permanently when the return is gone', async () => {
    returns.findById.mockResolvedValue(null);
    await expect(
      handlers.returnStatus({ returnId: 'x', status: 'APPROVED' }),
    ).rejects.toBeInstanceOf(PermanentJobError);
  });

  it('fails permanently when the order is gone', async () => {
    orders.findById.mockResolvedValue(null);
    await expect(handlers.orderConfirmation({ orderId: 'gone' })).rejects.toBeInstanceOf(
      PermanentJobError,
    );
  });

  it('fails permanently when the user is gone', async () => {
    users.findById.mockResolvedValue(null);
    await expect(handlers.welcome({ userId: 'gone' })).rejects.toBeInstanceOf(PermanentJobError);
  });

  it('throws a retryable error when the provider refuses the message', async () => {
    email.sendWelcomeEmail.mockResolvedValue(false);
    await expect(handlers.welcome({ userId: 'u1' })).rejects.toThrow(
      'Email provider did not accept the message',
    );
  });

  it('delivers notifications end to end through the queue and worker', async () => {
    const store = new InMemoryJobStore();
    const notifications = new NotificationService(store);
    const worker = handlers.registerOn(new JobWorker(store));

    await notifications.welcome('u1');
    await notifications.orderPlaced('o1');
    await notifications.orderStatusChanged('o1', 'SHIPPED');
    await notifications.passwordReset('a@b.c');
    // Duplicate confirmations for the same order collapse into one job.
    await notifications.orderPlaced('o1');

    expect(await worker.drain()).toBe(4);
    expect(store.all().every((job) => job.status === JobStatus.COMPLETED)).toBe(true);
    expect(email.sendOrderConfirmation).toHaveBeenCalledTimes(1);
    expect(
      store.all().find((job) => job.type === JOB_TYPES.PASSWORD_RESET_EMAIL)?.maxAttempts,
    ).toBe(3);
  });
});
