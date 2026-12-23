import { PaymentStatus } from '../../domain/enums/PaymentStatus';

export interface CreateCheckoutSessionDto {
  orderId: string;
  successUrl?: string;
  cancelUrl?: string;
}

export interface RefundPaymentDto {
  amount?: number;
  reason?: string;
}

export interface PaymentResponseDto {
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
  refundReason?: string | null;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

export interface CheckoutSessionResponseDto {
  paymentId: string;
  sessionId: string;
  checkoutUrl: string;
  orderId: string;
  amount: number;
  currency: string;
}
