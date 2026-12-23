import mongoose from 'mongoose';
import { ProductQueryDto } from '../../../application/dtos/product.dto';
import { STOREFRONT_PRODUCT_STATUSES } from '../../../domain/enums/ProductStatus';
import { literalSearch } from '../../../shared/utils/literalSearch';

export const LOW_STOCK_FILTER = {
  $expr: { $lte: ['$stock', { $ifNull: ['$lowStockThreshold', 5] }] },
};

export function buildProductFilter(query: ProductQueryDto): Record<string, any> {
  const filter: Record<string, any> = {};

  if (query.storefrontOnly) {
    const statuses = query.status
      ? STOREFRONT_PRODUCT_STATUSES.filter((status) => status === query.status)
      : STOREFRONT_PRODUCT_STATUSES;
    filter.status = { $in: statuses };
    filter.isActive = true;
  } else if (query.status) {
    filter.status = query.status;
  }

  if (!query.storefrontOnly && query.isActive !== undefined) {
    filter.isActive = query.isActive;
  }

  if (query.isFeatured !== undefined) {
    filter.isFeatured = query.isFeatured;
  }

  if (query.categoryId) {
    if (mongoose.Types.ObjectId.isValid(query.categoryId)) {
      filter.categoryId = new mongoose.Types.ObjectId(query.categoryId);
    }
  }

  if (query.inStock) {
    filter.stock = { $gt: 0 };
  }

  if (query.lowStockOnly) {
    Object.assign(filter, LOW_STOCK_FILTER);
  }

  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    filter.price = {};
    if (query.minPrice !== undefined) filter.price.$gte = query.minPrice;
    if (query.maxPrice !== undefined) filter.price.$lte = query.maxPrice;
  }

  if (query.tags) {
    const tagArray = Array.isArray(query.tags) ? query.tags : [query.tags];
    filter.tags = { $in: tagArray };
  }

  if (query.search) {
    const searchRegex = literalSearch(query.search);
    filter.$or = [
      { name: searchRegex },
      { description: searchRegex },
      { sku: searchRegex },
      { tags: searchRegex },
    ];
  }

  return filter;
}
