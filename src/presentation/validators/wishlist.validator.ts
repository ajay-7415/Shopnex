import { z } from 'zod';

export const productIdParamSchema = z.object({
  params: z.object({
    productId: z.string().min(1, 'Product ID is required').trim(),
  }),
});

export const moveToCartSchema = productIdParamSchema.extend({
  body: z.object({ variantId: z.string().trim().optional() }).optional(),
});
