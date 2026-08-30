import { PaymentStatus } from '../enums/PaymentStatus';

export interface IPayment {
  id: string;
  orderId: string;
  userId: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  status: PaymentStatus;
  transactionId?: string | null;
  stripeSessionId?: string | null;
  stripePaymentIntentId?: string | null;
  refundId?: string | null;
  refundAmount?: number | null;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}
