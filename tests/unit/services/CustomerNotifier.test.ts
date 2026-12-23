import 'reflect-metadata';
import { CustomerNotifier } from '../../../src/application/services/CustomerNotifier';
import { IOrder } from '../../../src/domain/entities/Order';
import { IUser } from '../../../src/domain/entities/User';
import { OrderStatus } from '../../../src/domain/enums/OrderStatus';

describe('CustomerNotifier (Unit Tests)', () => {
  const customer = { id: 'user-1', email: 'jane@example.com', firstName: 'Jane' } as IUser;
  const order = {
    orderNumber: 'ORD-1',
    userId: 'user-1',
    orderStatus: OrderStatus.SHIPPED,
    items: [{ name: 'Lamp', quantity: 2, price: 10, itemTotal: 20 }],
    subtotal: 20,
    discount: 5,
    tax: 1,
    shippingFee: 4,
    totalAmount: 20,
    shippingAddress: {
      fullName: 'Jane Doe',
      phone: '2025550100',
      addressLine1: '1 Main St',
      addressLine2: 'Apt 2',
      city: 'Boston',
      state: 'MA',
      postalCode: '02101',
      country: 'US',
    },
  } as unknown as IOrder;

  const findById = jest.fn();
  const sendWelcomeEmail = jest.fn();
  const sendOrderConfirmation = jest.fn();
  const sendOrderStatusUpdate = jest.fn();
  const settled = () => new Promise((resolve) => setImmediate(resolve));
  let notifier: CustomerNotifier;

  beforeEach(() => {
    findById.mockResolvedValue(customer);
    sendWelcomeEmail.mockResolvedValue(true);
    sendOrderConfirmation.mockResolvedValue(true);
    sendOrderStatusUpdate.mockResolvedValue(true);
    notifier = new CustomerNotifier(
      { findById },
      { sendWelcomeEmail, sendOrderConfirmation, sendOrderStatusUpdate },
    );
  });

  it('welcomes a new customer', () => {
    notifier.welcome(customer);
    expect(sendWelcomeEmail).toHaveBeenCalledWith('jane@example.com', 'Jane');
  });

  it('confirms an order with its items, totals and address', async () => {
    notifier.orderConfirmed(order);
    await settled();

    expect(sendOrderConfirmation).toHaveBeenCalledWith(
      expect.objectContaining({
        orderNumber: 'ORD-1',
        customerEmail: 'jane@example.com',
        items: [{ productName: 'Lamp', quantity: 2, unitPrice: 10, total: 20 }],
        discountAmount: 5,
        totalAmount: 20,
        shippingAddress: expect.objectContaining({ street: '1 Main St, Apt 2', city: 'Boston' }),
      }),
    );
  });

  it('announces a new order status', async () => {
    notifier.orderStatusChanged(order);
    await settled();

    expect(sendOrderStatusUpdate).toHaveBeenCalledWith(
      'jane@example.com',
      'Jane',
      'ORD-1',
      'shipped',
    );
  });

  it('never fails the caller, and skips deleted accounts', async () => {
    sendWelcomeEmail.mockRejectedValue(new Error('SMTP down'));
    findById.mockResolvedValue(null);

    expect(() => notifier.welcome(customer)).not.toThrow();
    expect(() => notifier.orderConfirmed(order)).not.toThrow();
    await settled();
    expect(sendOrderConfirmation).not.toHaveBeenCalled();
  });
});
