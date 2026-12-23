import { IOrder } from '../../domain/entities/Order';

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function renderOrderReceipt(order: IOrder): string {
  const rows = order.items
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(item.name)}</td>
        <td>${item.quantity}</td>
        <td>${money.format(item.price)}</td>
        <td>${money.format(item.itemTotal)}</td>
      </tr>`,
    )
    .join('');
  const address = order.shippingAddress;
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Receipt ${escapeHtml(order.orderNumber)}</title>
<style>
  body { font: 16px system-ui, sans-serif; max-width: 48rem; margin: 3rem auto; padding: 0 1rem; }
  h1 { margin-bottom: .25rem; }
  table { width: 100%; border-collapse: collapse; margin: 2rem 0; }
  th, td { text-align: left; padding: .65rem; border-bottom: 1px solid #ccc; }
  td:not(:first-child), th:not(:first-child) { text-align: right; }
  dl { display: grid; grid-template-columns: 1fr auto; line-height: 1.6; }
  dd { text-align: right; }
</style>
<h1>ShopNex order receipt</h1>
<p>Order ${escapeHtml(order.orderNumber)} &middot; ${order.createdAt.toISOString().slice(0, 10)}</p>
<p>Ship to<br>
  ${escapeHtml(address.fullName)}<br>
  ${escapeHtml(address.addressLine1)}<br>
  ${address.addressLine2 ? escapeHtml(address.addressLine2) + '<br>' : ''}
  ${escapeHtml(address.city)}, ${escapeHtml(address.state)} ${escapeHtml(address.postalCode)}<br>
  ${escapeHtml(address.country)}
</p>
<table>
  <thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Total</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
<dl>
  <dt>Subtotal</dt><dd>${money.format(order.subtotal)}</dd>
  <dt>Discount</dt><dd>&minus;${money.format(order.discount)}</dd>
  <dt>Shipping</dt><dd>${money.format(order.shippingFee)}</dd>
  <dt>Tax</dt><dd>${money.format(order.tax)}</dd>
  <dt><strong>Order total</strong></dt><dd><strong>${money.format(order.totalAmount)}</strong></dd>
</dl>
</html>`;
}
