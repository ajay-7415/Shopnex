import { injectable, inject } from 'tsyringe';
import { IProductRepository } from '../interfaces/IProductRepository';
import {
  InventoryItemDto,
  InventoryQueryDto,
  UpdateInventoryStockDto,
  BulkInventoryUpdateDto,
  BulkInventoryUpdateResultDto,
} from '../dtos/inventory.dto';
import { NotFoundError } from '../../shared/errors';
import { parsePagination, buildPaginationMeta } from '../../shared/utils/pagination';

@injectable()
export class InventoryService {
  constructor(
    @inject('IProductRepository')
    private readonly productRepository: IProductRepository,
  ) {}

  private mapToInventoryItem(product: any): InventoryItemDto {
    const threshold = product.lowStockThreshold ?? 5;
    let stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock' = 'in_stock';

    if (product.stock <= 0) {
      stockStatus = 'out_of_stock';
    } else if (product.stock <= threshold) {
      stockStatus = 'low_stock';
    }

    return {
      productId: product.id,
      name: product.name,
      sku: product.sku,
      stock: product.stock,
      lowStockThreshold: threshold,
      stockStatus,
      price: product.price,
      isActive: product.isActive ?? true,
    };
  }

  async getInventory(query: InventoryQueryDto): Promise<{
    items: InventoryItemDto[];
    meta: any;
  }> {
    const { page, limit } = parsePagination(query as Record<string, unknown>);

    const { products, total } = await this.productRepository.findAll({
      page,
      limit,
      search: query.search,
      ...(query.lowStockOnly ? { lowStockOnly: true } : {}),
    });

    return {
      items: products.map((p) => this.mapToInventoryItem(p)),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async getLowStockAlerts(): Promise<InventoryItemDto[]> {
    const limit = 100;
    const items: InventoryItemDto[] = [];
    for (let page = 1; ; page++) {
      const { products, total } = await this.productRepository.findAll({
        page,
        limit,
        lowStockOnly: true,
        isActive: true,
        sortBy: '_id',
        sortOrder: 'asc',
      });
      items.push(...products.map((product) => this.mapToInventoryItem(product)));
      if (products.length < limit || page * limit >= total) return items;
    }
  }

  async updateStock(productId: string, dto: UpdateInventoryStockDto): Promise<InventoryItemDto> {
    const existing = await this.productRepository.findById(productId);
    if (!existing) {
      throw new NotFoundError('Product');
    }

    const updatePayload: any = { stock: dto.stock };
    if (dto.lowStockThreshold !== undefined) {
      updatePayload.lowStockThreshold = dto.lowStockThreshold;
    }

    const updated = await this.productRepository.update(productId, updatePayload);
    return this.mapToInventoryItem(updated);
  }

  async bulkUpdateStock(dto: BulkInventoryUpdateDto): Promise<BulkInventoryUpdateResultDto> {
    let updatedCount = 0;
    const errors: Array<{ identifier: string; message: string }> = [];

    for (const item of dto.items) {
      try {
        let product: any = null;

        if (item.productId) {
          product = await this.productRepository.findById(item.productId);
        } else if (item.sku) {
          product = await this.productRepository.findBySku(item.sku);
        }

        if (!product) {
          errors.push({
            identifier: item.productId || item.sku || 'unknown',
            message: 'Product not found',
          });
          continue;
        }

        const updatePayload: any = { stock: item.stock };
        if (item.lowStockThreshold !== undefined) {
          updatePayload.lowStockThreshold = item.lowStockThreshold;
        }

        await this.productRepository.update(product.id, updatePayload);
        updatedCount++;
      } catch (err: any) {
        errors.push({
          identifier: item.productId || item.sku || 'unknown',
          message: err.message || 'Update failed',
        });
      }
    }

    return { updatedCount, errors };
  }
}
