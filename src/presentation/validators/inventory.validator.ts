import { z } from 'zod';

export const updateInventoryStockSchema = z.object({
  body: z.object({
    stock: z.number().int().nonnegative('Stock cannot be negative'),
    lowStockThreshold: z.number().int().nonnegative('Threshold cannot be negative').optional(),
  }),
});

export const bulkInventoryUpdateSchema = z.object({
  body: z.object({
    items: z
      .array(
        z.object({
          productId: z.string().optional(),
          sku: z.string().optional(),
          stock: z.number().int().nonnegative('Stock cannot be negative'),
          lowStockThreshold: z.number().int().nonnegative().optional(),
        }),
      )
      .min(1, 'At least one inventory item is required')
      .max(500, 'At most 500 inventory items can be updated at once'),
  }),
});

export const inventoryQuerySchema = z.object({
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    lowStockOnly: z.string().optional(),
    search: z.string().max(100).optional(),
  }),
});
