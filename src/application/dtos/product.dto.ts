import { ProductStatus } from '../../domain/enums/ProductStatus';

export interface CreateProductVariantDto {
  sku?: string;
  name: string;
  price: number;
  compareAtPrice?: number;
  stock: number;
  attributes?: Record<string, string>;
  image?: string;
}

export interface CreateProductDto {
  name: string;
  slug?: string;
  sku?: string;
  description?: string;
  shortDescription?: string;
  price: number;
  compareAtPrice?: number;
  costPrice?: number;
  stock?: number;
  lowStockThreshold?: number;
  status?: ProductStatus;
  categoryId?: string | null;
  tags?: string[];
  images?: string[];
  variants?: CreateProductVariantDto[];
  attributes?: Record<string, string>;
  isFeatured?: boolean;
  isActive?: boolean;
}

export interface UpdateProductVariantDto {
  id?: string;
  sku?: string;
  name?: string;
  price?: number;
  compareAtPrice?: number | null;
  stock?: number;
  attributes?: Record<string, string>;
  image?: string;
}

export interface UpdateProductDto {
  name?: string;
  slug?: string;
  sku?: string;
  description?: string;
  shortDescription?: string;
  price?: number;
  compareAtPrice?: number | null;
  costPrice?: number | null;
  stock?: number;
  lowStockThreshold?: number;
  status?: ProductStatus;
  categoryId?: string | null;
  tags?: string[];
  images?: string[];
  variants?: UpdateProductVariantDto[];
  attributes?: Record<string, string>;
  isFeatured?: boolean;
  isActive?: boolean;
}

export interface ProductQueryDto {
  storefrontOnly?: boolean;
  page?: number;
  limit?: number;
  search?: string;
  categoryId?: string;
  minPrice?: number;
  maxPrice?: number;
  status?: ProductStatus;
  inStock?: boolean;
  lowStockOnly?: boolean;
  isFeatured?: boolean;
  isActive?: boolean;
  tags?: string | string[];
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface UpdateStockDto {
  stock: number;
  variantId?: string;
}
