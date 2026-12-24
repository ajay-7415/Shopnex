import { z } from 'zod';
import { PaymentMethod } from '../../domain/enums/PaymentMethod';
import { OrderStatus } from '../../domain/enums/OrderStatus';
import { CONSTANTS } from '../../config/constants';

const ShippingAddressValidator = z.object({
  fullName: z.string().min(2, 'Full name must be at least 2 characters').max(100).trim(),
  phone: z.string().min(5, 'Phone number must be at least 5 characters').max(30).trim(),
  addressLine1: z.string().min(3, 'Address line 1 is required').max(200).trim(),
  addressLine2: z.string().max(200).trim().optional(),
  city: z.string().min(2, 'City is required').max(100).trim(),
  state: z.string().min(2, 'State/Province is required').max(100).trim(),
  postalCode: z.string().min(2, 'Postal code is required').max(20).trim(),
  country: z.string().min(2, 'Country is required').max(100).trim(),
});

export const createOrderSchema = z.object({
  body: z.object({
    shippingAddress: ShippingAddressValidator,
    paymentMethod: z.nativeEnum(PaymentMethod).default(PaymentMethod.STRIPE),
    couponCode: z.string().max(50).trim().optional().nullable(),
    notes: z.string().max(1000).trim().optional().nullable(),
    items: z
      .array(
        z.object({
          productId: z.string().min(1, 'Product ID is required').trim(),
          variantId: z.string().trim().optional().nullable(),
          quantity: z.number().int().min(1, 'Quantity must be at least 1'),
        }),
      )
      .max(
        CONSTANTS.MAX_ORDER_ITEMS,
        `An order can contain at most ${CONSTANTS.MAX_ORDER_ITEMS} items`,
      )
      .optional(),
  }),
});

export const updateOrderStatusSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Order ID is required').trim(),
  }),
  body: z.object({
    status: z.nativeEnum(OrderStatus),
    trackingNumber: z.string().max(100).trim().optional().nullable(),
    comment: z.string().max(1000).trim().optional().nullable(),
  }),
});

export const cancelOrderSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Order ID is required').trim(),
  }),
  body: z
    .object({
      reason: z.string().max(1000).trim().optional(),
    })
    .optional(),
});

export const orderQuerySchema = z.object({
  query: z
    .object({
      page: z.coerce.number().int().min(1).optional().default(1),
      limit: z.coerce.number().int().min(1).max(100).optional().default(10),
      status: z.nativeEnum(OrderStatus).optional(),
      startDate: z.string().datetime({ offset: true }).optional(),
      endDate: z.string().datetime({ offset: true }).optional(),
    })
    .optional(),
});

export const orderIdParamSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Order ID is required').trim(),
  }),
});
