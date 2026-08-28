import { z } from 'zod';

export const addToCartSchema = z.object({
  body: z.object({
    productId: z.string().min(1, 'Product ID is required').trim(),
    variantId: z.string().trim().optional(),
    quantity: z.number().int().min(1, 'Quantity must be at least 1').default(1),
  }),
});

export const updateCartItemQuantitySchema = z.object({
  params: z.object({
    productId: z.string().min(1, 'Product ID is required').trim(),
  }),
  body: z.object({
    quantity: z.number().int().min(0, 'Quantity cannot be negative'),
    variantId: z.string().trim().optional(),
  }),
});

export const removeCartItemSchema = z.object({
  params: z.object({
    productId: z.string().min(1, 'Product ID is required').trim(),
  }),
  query: z.object({
    variantId: z.string().trim().optional(),
  }),
});
