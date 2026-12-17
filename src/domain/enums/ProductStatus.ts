export enum ProductStatus {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
  OUT_OF_STOCK = 'OUT_OF_STOCK',
  ARCHIVED = 'ARCHIVED',
}

export const STOREFRONT_PRODUCT_STATUSES = [ProductStatus.PUBLISHED, ProductStatus.OUT_OF_STOCK];
