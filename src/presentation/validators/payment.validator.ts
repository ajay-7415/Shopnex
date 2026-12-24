import { z } from 'zod';
import { isTrustedUrl } from '../../config/frontendUrl';

/** Stripe sends the shopper here from its own page, so a foreign link would be a trusted-looking redirect. */
const returnUrl = (label: string) =>
  z
    .string()
    .url({ message: `Invalid ${label} URL`, abort: true })
    .refine(isTrustedUrl, `The ${label} URL must lead to the storefront`)
    .optional();

export const createCheckoutSessionSchema = z.object({
  body: z.object({
    orderId: z.string().min(1, 'Order ID is required').trim(),
    successUrl: returnUrl('success'),
    cancelUrl: returnUrl('cancel'),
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
