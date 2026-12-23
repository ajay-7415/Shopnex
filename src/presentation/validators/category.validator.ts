import { z } from 'zod';

export const createCategorySchema = z.object({
  body: z.object({
    name: z
      .string()
      .min(1, 'Category name is required')
      .max(100, 'Name cannot exceed 100 characters')
      .trim(),
    slug: z.string().max(100).trim().optional(),
    description: z.string().max(1000).trim().optional(),
    image: z.string().trim().optional(),
    parentId: z.string().nullable().optional(),
    displayOrder: z.number().int().optional(),
    isActive: z.boolean().optional(),
  }),
});

export const updateCategorySchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Category ID is required'),
  }),
  body: z.object({
    name: z.string().min(1).max(100).trim().optional(),
    slug: z.string().max(100).trim().optional(),
    description: z.string().max(1000).trim().optional(),
    image: z.string().trim().optional(),
    parentId: z.string().nullable().optional(),
    displayOrder: z.number().int().optional(),
    isActive: z.boolean().optional(),
  }),
});

export const categoryIdParamSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Category ID is required'),
  }),
});

export const categorySlugParamSchema = z.object({
  params: z.object({
    slug: z.string().min(1, 'Category slug is required').trim(),
  }),
});

export const categoryQuerySchema = z.object({
  query: z.object({
    page: z.string().regex(/^\d+$/).transform(Number).optional(),
    limit: z.string().regex(/^\d+$/).transform(Number).optional(),
    parentId: z.string().optional(),
    isActive: z
      .string()
      .transform((val) => val === 'true')
      .optional(),
    level: z.string().regex(/^\d+$/).transform(Number).optional(),
    search: z.string().trim().max(100).optional(),
    sortBy: z.enum(['displayOrder', 'name', 'level', 'createdAt', 'updatedAt']).optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
  }),
});
