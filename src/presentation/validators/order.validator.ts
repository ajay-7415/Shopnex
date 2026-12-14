import { z } from 'zod';
import { PaymentMethod } from '../../domain/enums/PaymentMethod';
import { OrderStatus } from '../../domain/enums/OrderStatus';

const ShippingAddressValidator = z.object({
  fullName: z.string().min(2, 'Full name must be at least 2 characters').trim(),
  phone: z.string().min(5, 'Phone number must be at least 5 characters').trim(),
  addressLine1: z.string().min(3, 'Address line 1 is required').trim(),
  addressLine2: z.string().trim().optional(),
  city: z.string().min(2, 'City is required').trim(),
  state: z.string().min(2, 'State/Province is required').trim(),
  postalCode: z.string().min(2, 'Postal code is required').trim(),
  country: z.string().min(2, 'Country is required').trim(),
});

export const createOrderSchema = z.object({
  body: z.object({
    shippingAddress: ShippingAddressValidator,
    paymentMethod: z.nativeEnum(PaymentMethod).default(PaymentMethod.STRIPE),
    couponCode: z.string().trim().optional().nullable(),
    notes: z.string().trim().optional().nullable(),
    items: z
      .array(
        z.object({
          productId: z.string().min(1, 'Product ID is required').trim(),
          variantId: z.string().trim().optional().nullable(),
          quantity: z.number().int().min(1, 'Quantity must be at least 1'),
        }),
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
    trackingNumber: z.string().trim().optional().nullable(),
    comment: z.string().trim().optional().nullable(),
  }),
});

export const cancelOrderSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Order ID is required').trim(),
  }),
  body: z
    .object({
      reason: z.string().trim().optional(),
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
