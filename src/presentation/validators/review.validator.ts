import { z } from 'zod';
import { ReviewStatus } from '../../domain/enums/ReviewStatus';

export const createReviewSchema = z.object({
  params: z.object({
    productId: z.string().min(1, 'Product ID is required').trim(),
  }),
  body: z.object({
    rating: z
      .number()
      .int('Rating must be an integer')
      .min(1, 'Rating must be at least 1')
      .max(5, 'Rating cannot exceed 5'),
    title: z
      .string()
      .trim()
      .min(2, 'Title must be at least 2 characters')
      .max(100, 'Title cannot exceed 100 characters'),
    comment: z
      .string()
      .trim()
      .min(5, 'Comment must be at least 5 characters')
      .max(1000, 'Comment cannot exceed 1000 characters'),
  }),
});

export const updateReviewSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Review ID is required').trim(),
  }),
  body: z.object({
    rating: z
      .number()
      .int('Rating must be an integer')
      .min(1, 'Rating must be at least 1')
      .max(5, 'Rating cannot exceed 5')
      .optional(),
    title: z.string().trim().min(2).max(100).optional(),
    comment: z.string().trim().min(5).max(1000).optional(),
  }),
});

export const moderateReviewSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Review ID is required').trim(),
  }),
  body: z.object({
    status: z.nativeEnum(ReviewStatus),
  }),
});

export const reviewIdParamSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Review ID is required').trim(),
  }),
});

export const productIdParamSchema = z.object({
  params: z.object({
    productId: z.string().min(1, 'Product ID is required').trim(),
  }),
});

export const reviewQuerySchema = z.object({
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    status: z.nativeEnum(ReviewStatus).optional(),
    productId: z.string().optional(),
  }),
});
