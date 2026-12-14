import type { IProduct } from '../../domain/entities/Product';

function csvCell(value: string | number): string {
  const text = String(value);
  const safe = typeof value === 'string' && /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function renderProductCsv(products: readonly IProduct[]): string {
  const header = 'id,sku,name,slug,price,stock,status';
  const lines = products.map(({ id, sku, name, slug, price, stock, status }) =>
    [id, sku, name, slug, price, stock, status].map(csvCell).join(','),
  );
  return [header, ...lines, ''].join('\r\n');
}
