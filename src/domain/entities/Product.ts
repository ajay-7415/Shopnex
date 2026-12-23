import { ProductStatus } from '../enums/ProductStatus';

export interface IProductVariant {
  id?: string;
  sku: string;
  name: string;
  price: number;
  compareAtPrice?: number;
  stock: number;
  attributes?: Record<string, string>;
  image?: string;
}

export interface IProduct {
  id: string;
  name: string;
  slug: string;
  sku: string;
  description?: string;
  shortDescription?: string;
  price: number;
  /** null in an update clears the value. */
  compareAtPrice?: number | null;
  costPrice?: number | null;
  stock: number;
  lowStockThreshold: number;
  status: ProductStatus;
  categoryId?: string | null;
  tags: string[];
  images: string[];
  variants: IProductVariant[];
  attributes?: Record<string, string>;
  averageRating: number;
  reviewCount: number;
  isFeatured: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
