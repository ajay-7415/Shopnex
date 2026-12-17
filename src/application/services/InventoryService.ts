import { injectable, inject } from 'tsyringe';
import { IProductRepository } from '../interfaces/IProductRepository';
import { IProduct } from '../../domain/entities/Product';
import {
  InventoryItemDto,
  InventoryQueryDto,
  UpdateInventoryStockDto,
  BulkInventoryUpdateDto,
  BulkInventoryUpdateResultDto,
} from '../dtos/inventory.dto';
import { NotFoundError } from '../../shared/errors';
import { logger } from '../../shared/logger/Logger';
import { parsePagination, buildPaginationMeta } from '../../shared/utils/pagination';

@injectable()
export class InventoryService {
  constructor(
    @inject('IProductRepository')
    private readonly productRepository: IProductRepository,
  ) {}

  private mapToInventoryItem(product: IProduct): InventoryItemDto {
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
    meta: ReturnType<typeof buildPaginationMeta>;
  }> {
    const { page, limit } = parsePagination(query);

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
    const { stock, lowStockThreshold } = dto;
    const updated = await this.productRepository.updateStock(
      productId,
      stock,
      undefined,
      lowStockThreshold,
    );
    if (!updated) throw new NotFoundError('Product');
    return this.mapToInventoryItem(updated);
  }

  async bulkUpdateStock(dto: BulkInventoryUpdateDto): Promise<BulkInventoryUpdateResultDto> {
    let updatedCount = 0;
    const errors: Array<{ identifier: string; message: string }> = [];

    for (const item of dto.items) {
      const identifier = item.productId || item.sku || 'unknown';
      try {
        const productId =
          item.productId ||
          (item.sku ? (await this.productRepository.findBySku(item.sku))?.id : undefined);
        if (!productId) throw new NotFoundError('Product');
        await this.updateStock(productId, item);
        updatedCount++;
      } catch (error) {
        if (!(error instanceof NotFoundError)) {
          logger.error({ err: error, identifier }, 'Inventory update failed');
        }
        errors.push({
          identifier,
          message: error instanceof NotFoundError ? error.message : 'Update failed',
        });
      }
    }

    return { updatedCount, errors };
  }
}
