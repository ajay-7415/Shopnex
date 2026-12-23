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
  /** Why staff made the latest refund. Internal: customers never see it. */
  refundReason?: string | null;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}
