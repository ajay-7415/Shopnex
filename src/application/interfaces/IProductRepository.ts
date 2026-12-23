import { IProduct } from '../../domain/entities/Product';
import { ProductQueryDto } from '../dtos/product.dto';

export type LowStockProduct = Pick<
  IProduct,
  'id' | 'name' | 'sku' | 'stock' | 'lowStockThreshold' | 'price' | 'isActive'
>;

export interface IProductRepository {
  create(data: Partial<IProduct>): Promise<IProduct>;
  findById(id: string): Promise<IProduct | null>;
  findBySlug(slug: string): Promise<IProduct | null>;
  findBySku(sku: string): Promise<IProduct | null>;
  findAll(query: ProductQueryDto): Promise<{ products: IProduct[]; total: number }>;
  /** Every active product at or below its low stock threshold, with only the stock fields. */
  findLowStock(): Promise<LowStockProduct[]>;
  findFeatured(limit?: number): Promise<IProduct[]>;
  update(id: string, data: Partial<IProduct>): Promise<IProduct | null>;
  delete(id: string): Promise<boolean>;
  updateStock(
    id: string,
    newStock: number,
    variantId?: string,
    lowStockThreshold?: number,
  ): Promise<IProduct | null>;
  existsBySlug(slug: string, excludeId?: string): Promise<boolean>;
  existsBySku(sku: string, excludeId?: string): Promise<boolean>;
}
