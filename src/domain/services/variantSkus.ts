import { ValidationError } from '../../shared/errors/AppError';

const normalize = (sku: string): string => sku.trim().toUpperCase();

/**
 * Returns a SKU for every variant. Those without one get the first free
 * `<product SKU>-V<number>`, starting from their position in the list.
 */
export function assignVariantSkus(productSku: string, skus: (string | undefined)[]): string[] {
  const used = new Set<string>();
  for (const sku of skus) {
    if (!sku) continue;
    if (used.has(normalize(sku))) {
      throw new ValidationError(`Variant SKU '${normalize(sku)}' is used more than once`);
    }
    used.add(normalize(sku));
  }

  return skus.map((sku, index) => {
    if (sku) return normalize(sku);
    let number = index + 1;
    while (used.has(`${productSku}-V${number}`)) number++;
    const generated = `${productSku}-V${number}`;
    used.add(generated);
    return generated;
  });
}
