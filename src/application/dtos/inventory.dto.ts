export interface InventoryItemDto {
  productId: string;
  name: string;
  sku: string;
  stock: number;
  lowStockThreshold: number;
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
  price: number;
  isActive: boolean;
}

export interface InventoryQueryDto {
  [key: string]: unknown;
  page?: number;
  limit?: number;
  lowStockOnly?: boolean;
  search?: string;
}

export interface UpdateInventoryStockDto {
  stock: number;
  lowStockThreshold?: number;
}

export interface BulkInventoryUpdateItemDto {
  productId?: string;
  sku?: string;
  stock: number;
  lowStockThreshold?: number;
}

export interface BulkInventoryUpdateDto {
  items: BulkInventoryUpdateItemDto[];
}

export interface BulkInventoryUpdateResultDto {
  updatedCount: number;
  errors: Array<{ identifier: string; message: string }>;
}
