import { inject, injectable } from 'tsyringe';
import { IOrder } from '../../domain/entities/Order';
import { IUser } from '../../domain/entities/User';
import { logger } from '../../shared/logger/Logger';
import { IEmailService } from '../interfaces/IEmailService';
import { IUserRepository } from '../interfaces/IUserRepository';

/**
 * Emails customers about their account and orders. Sending happens in the
 * background and never fails the request. Call it after the transaction commits,
 * so a rolled back change is not announced.
 */
@injectable()
export class CustomerNotifier {
  constructor(
    @inject('IUserRepository')
    private readonly userRepository: Pick<IUserRepository, 'findById'>,
    @inject('IEmailService')
    private readonly emailService: Pick<
      IEmailService,
      'sendWelcomeEmail' | 'sendOrderConfirmation' | 'sendOrderStatusUpdate'
    >,
  ) {}

  welcome(user: IUser): void {
    this.inBackground('welcome', () =>
      this.emailService.sendWelcomeEmail(user.email, user.firstName),
    );
  }

  orderConfirmed(order: IOrder): void {
    this.inBackground('order confirmation', async () => {
      const customer = await this.userRepository.findById(order.userId);
      if (!customer) return;
      const { addressLine1, addressLine2, ...address } = order.shippingAddress;
      await this.emailService.sendOrderConfirmation({
        orderNumber: order.orderNumber,
        customerName: customer.firstName,
        customerEmail: customer.email,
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
          ...address,
          street: [addressLine1, addressLine2].filter(Boolean).join(', '),
        },
      });
    });
  }

  orderStatusChanged(order: IOrder): void {
    this.inBackground('order status', async () => {
      const customer = await this.userRepository.findById(order.userId);
      if (!customer) return;
      await this.emailService.sendOrderStatusUpdate(
        customer.email,
        customer.firstName,
        order.orderNumber,
        order.orderStatus.toLowerCase(),
      );
    });
  }

  private inBackground(email: string, send: () => Promise<unknown>): void {
    void send().catch((err: unknown) => {
      logger.error({ err, email }, 'Could not notify customer');
    });
  }
}
