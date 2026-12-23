import { z } from 'zod';

export const createCheckoutSessionSchema = z.object({
  body: z.object({
    orderId: z.string().min(1, 'Order ID is required').trim(),
    successUrl: z.string().url('Invalid success URL').optional(),
    cancelUrl: z.string().url('Invalid cancel URL').optional(),
  }),
});

export const refundPaymentSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Payment ID is required').trim(),
  }),
  body: z.object({
    amount: z.number().positive('Refund amount must be greater than 0').optional(),
    reason: z.string().trim().max(500, 'Reason cannot exceed 500 characters').optional(),
  }),
});

export const getPaymentByIdSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Payment ID is required').trim(),
  }),
});

export const getPaymentByOrderSchema = z.object({
  params: z.object({
    orderId: z.string().min(1, 'Order ID is required').trim(),
  }),
});
