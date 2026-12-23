import { ValidationError } from '../../shared/errors/AppError';
import { IProduct, IProductVariant } from '../entities/Product';

/** The stock of a product: the sum of its variants, or its own value when it has none. */
export function totalStock(
  variants: readonly Pick<IProductVariant, 'stock'>[],
  ownStock: number,
): number {
  return variants.length > 0
    ? variants.reduce((total, variant) => total + variant.stock, 0)
    : ownStock;
}

/** Shoppers buy a variant, so setting only the total would not change what can be sold. */
export function assertCanSetTotalStock(product: IProduct, stock: number): void {
  if (totalStock(product.variants ?? [], stock) !== stock) {
    throw new ValidationError(
      `'${product.name}' has variants. Set the stock of each variant instead of the total`,
    );
  }
}
