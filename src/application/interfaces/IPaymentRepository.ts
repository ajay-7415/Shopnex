import { IPayment } from '../../domain/entities/Payment';

export interface IPaymentRepository {
  create(data: Partial<IPayment>): Promise<IPayment>;
  findById(id: string): Promise<IPayment | null>;
  findByOrderId(orderId: string): Promise<IPayment | null>;
  findByStripeSessionId(sessionId: string): Promise<IPayment | null>;
  findByPaymentIntentId(paymentIntentId: string): Promise<IPayment | null>;
  findByTransactionId(transactionId: string): Promise<IPayment | null>;
  update(id: string, data: Partial<IPayment>): Promise<IPayment | null>;
  findUserPayments(
    userId: string,
    limit?: number,
    skip?: number,
  ): Promise<{ payments: IPayment[]; total: number }>;
}
