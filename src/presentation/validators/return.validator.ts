import { z } from 'zod';
import { ReturnReason, ReturnStatus } from '../../domain/entities/ReturnRequest';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid ID');

export const createReturnSchema = z.object({
  params: z.object({ orderId: objectId }),
  body: z.object({
    items: z
      .array(
        z.object({
          productId: objectId,
          variantId: z.string().trim().min(1).max(64).nullable().optional(),
          quantity: z.number().int().min(1).max(1000),
        }),
      )
      .min(1, 'Choose at least one item to return')
      .max(50),
    reason: z.enum(ReturnReason),
    note: z.string().trim().max(1000).optional(),
  }),
});

export const returnIdSchema = z.object({
  params: z.object({ id: objectId }),
});

export const listReturnsSchema = z.object({
  query: z.object({
    status: z.enum(ReturnStatus).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  }),
});

export const approveReturnSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ note: z.string().trim().max(1000).optional() }),
});

export const rejectReturnSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ note: z.string().trim().min(3, 'Tell the customer why').max(1000) }),
});

export const receiveReturnSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({
    restock: z.boolean().default(true),
    note: z.string().trim().max(1000).optional(),
  }),
});

export const refundReturnSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ reference: z.string().trim().min(1).max(200).optional() }),
});
