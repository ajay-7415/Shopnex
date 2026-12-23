import { z } from 'zod';
import { ProductStatus } from '../../domain/enums/ProductStatus';

const variantSchema = z.object({
  sku: z.string().max(100).trim().optional(),
  name: z.string().min(1, 'Variant name is required').max(100).trim(),
  price: z.number().nonnegative('Price cannot be negative'),
  compareAtPrice: z.number().nonnegative().optional(),
  stock: z.number().int().nonnegative('Stock cannot be negative'),
  attributes: z.record(z.string(), z.string()).optional(),
  image: z.string().trim().optional(),
});

// Updates accept null to clear an optional price.
const updateVariantSchema = z.object({
  id: z.string().optional(),
  sku: z.string().max(100).trim().optional(),
  name: z.string().min(1).max(100).trim().optional(),
  price: z.number().nonnegative().optional(),
  compareAtPrice: z.number().nonnegative().nullable().optional(),
  stock: z.number().int().nonnegative().optional(),
  attributes: z.record(z.string(), z.string()).optional(),
  image: z.string().trim().optional(),
});

export const createProductSchema = z.object({
  body: z.object({
    name: z.string().min(1, 'Product name is required').max(200).trim(),
    slug: z.string().max(200).trim().optional(),
    sku: z.string().max(100).trim().optional(),
    description: z.string().trim().optional(),
    shortDescription: z.string().max(500).trim().optional(),
    price: z.number().nonnegative('Price cannot be negative'),
    compareAtPrice: z.number().nonnegative().optional(),
    costPrice: z.number().nonnegative().optional(),
    stock: z.number().int().nonnegative().optional(),
    lowStockThreshold: z.number().int().nonnegative().optional(),
    status: z.nativeEnum(ProductStatus).optional(),
    categoryId: z.string().nullable().optional(),
    tags: z.array(z.string().trim()).optional(),
    images: z.array(z.string().trim()).optional(),
    variants: z.array(variantSchema).optional(),
    attributes: z.record(z.string(), z.string()).optional(),
    isFeatured: z.boolean().optional(),
    isActive: z.boolean().optional(),
  }),
});

export const updateProductSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Product ID is required'),
  }),
  body: z.object({
    name: z.string().min(1).max(200).trim().optional(),
    slug: z.string().max(200).trim().optional(),
    sku: z.string().max(100).trim().optional(),
    description: z.string().trim().optional(),
    shortDescription: z.string().max(500).trim().optional(),
    price: z.number().nonnegative().optional(),
    compareAtPrice: z.number().nonnegative().nullable().optional(),
    costPrice: z.number().nonnegative().nullable().optional(),
    stock: z.number().int().nonnegative().optional(),
    lowStockThreshold: z.number().int().nonnegative().optional(),
    status: z.nativeEnum(ProductStatus).optional(),
    categoryId: z.string().nullable().optional(),
    tags: z.array(z.string().trim()).optional(),
    images: z.array(z.string().trim()).optional(),
    variants: z.array(updateVariantSchema).optional(),
    attributes: z.record(z.string(), z.string()).optional(),
    isFeatured: z.boolean().optional(),
    isActive: z.boolean().optional(),
  }),
});

export const productIdParamSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Product ID is required'),
  }),
});

export const productSlugParamSchema = z.object({
  params: z.object({
    slug: z.string().min(1, 'Product slug is required').trim(),
  }),
});

export const productQuerySchema = z.object({
  query: z.object({
    page: z.string().regex(/^\d+$/).transform(Number).optional(),
    limit: z.string().regex(/^\d+$/).transform(Number).optional(),
    search: z.string().trim().max(100).optional(),
    categoryId: z.string().optional(),
    minPrice: z
      .string()
      .regex(/^\d+(\.\d+)?$/)
      .transform(Number)
      .optional(),
    maxPrice: z
      .string()
      .regex(/^\d+(\.\d+)?$/)
      .transform(Number)
      .optional(),
    status: z.nativeEnum(ProductStatus).optional(),
    inStock: z
      .string()
      .transform((val) => val === 'true')
      .optional(),
    isFeatured: z
      .string()
      .transform((val) => val === 'true')
      .optional(),
    isActive: z
      .string()
      .transform((val) => val === 'true')
      .optional(),
    tags: z.union([z.string(), z.array(z.string())]).optional(),
    // costPrice is left out: sorting by it would reveal margins to the public.
    sortBy: z
      .enum([
        'createdAt',
        'updatedAt',
        'name',
        'price',
        'compareAtPrice',
        'stock',
        'averageRating',
        'reviewCount',
      ])
      .optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
  }),
});

export const updateStockSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Product ID is required'),
  }),
  body: z.object({
    stock: z.number().int().nonnegative('Stock cannot be negative'),
    variantId: z.string().optional(),
  }),
});
