import { z } from 'zod';

export const createCouponSchema = z.object({
  body: z.object({
    code: z
      .string()
      .min(3, 'Code must be at least 3 characters')
      .max(30, 'Code cannot exceed 30 characters')
      .regex(/^[A-Za-z0-9_-]+$/, 'Code can only contain letters, numbers, hyphens, and underscores')
      .trim(),
    description: z.string().max(500).optional(),
    discountType: z.enum(['percentage', 'fixed']),
    discountAmount: z.number().positive('Discount amount must be greater than 0'),
    minOrderAmount: z.number().min(0, 'Minimum order amount cannot be negative').optional(),
    maxDiscountAmount: z.number().positive('Maximum discount amount must be positive').optional(),
    startDate: z.string().optional(),
    expiryDate: z.string().min(1, 'Expiry date is required'),
    usageLimit: z.number().int().positive('Usage limit must be positive').optional(),
    perUserLimit: z.number().int().positive('Per user limit must be positive').optional(),
    isActive: z.boolean().optional(),
    applicableCategories: z.array(z.string()).optional(),
    applicableProducts: z.array(z.string()).optional(),
  }),
});

export const updateCouponSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Coupon ID is required'),
  }),
  body: z.object({
    description: z.string().max(500).optional(),
    discountType: z.enum(['percentage', 'fixed']).optional(),
    discountAmount: z.number().positive('Discount amount must be greater than 0').optional(),
    minOrderAmount: z.number().min(0).optional(),
    // null lifts the limit
    maxDiscountAmount: z.number().positive().nullable().optional(),
    startDate: z.string().optional(),
    expiryDate: z.string().optional(),
    usageLimit: z.number().int().positive().nullable().optional(),
    perUserLimit: z.number().int().positive().nullable().optional(),
    isActive: z.boolean().optional(),
    applicableCategories: z.array(z.string()).optional(),
    applicableProducts: z.array(z.string()).optional(),
  }),
});

export const validateCouponSchema = z.object({
  body: z.object({
    code: z.string().min(1, 'Coupon code is required').trim(),
    cartSubtotal: z.number().min(0, 'Cart subtotal cannot be negative'),
    itemCategoryIds: z.array(z.string()).optional(),
    itemProductIds: z.array(z.string()).optional(),
    items: z
      .array(
        z.object({
          productId: z.string().min(1),
          categoryId: z.string().nullable().optional(),
          itemTotal: z.number().min(0),
        }),
      )
      .min(1)
      .max(100)
      .optional(),
  }),
});

export const couponQuerySchema = z.object({
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    isActive: z.string().optional(),
    search: z.string().trim().max(100).optional(),
    discountType: z.enum(['percentage', 'fixed']).optional(),
  }),
});

export const getCouponParamsSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Coupon ID is required'),
  }),
});
