import { IOrder } from '../../src/domain/entities/Order';
import { renderOrderReceipt } from '../../src/presentation/controllers/orderReceipt';
import { bulkInventoryUpdateSchema } from '../../src/presentation/validators/inventory.validator';
import { createOrderSchema } from '../../src/presentation/validators/order.validator';

const shippingAddress = {
  fullName: 'Test <Customer>',
  phone: '2025550100',
  addressLine1: '100 Test Street',
  city: 'Washington',
  state: 'DC',
  postalCode: '20001',
  country: 'US',
};

describe('Order receipt', () => {
  it('shows the date separator and discount sign, and escapes customer text', () => {
    const html = renderOrderReceipt({
      orderNumber: 'ORD-1',
      createdAt: new Date('2026-01-02T00:00:00Z'),
      shippingAddress,
      items: [],
      subtotal: 20,
      discount: 5,
      shippingFee: 0,
      tax: 0,
      totalAmount: 15,
    } as unknown as IOrder);

    expect(html).toContain('Order ORD-1 &middot; 2026-01-02');
    expect(html).toContain('<dd>&minus;$5.00</dd>');
    expect(html).toContain('Test &lt;Customer&gt;');
  });
});

describe('Request size limits', () => {
  const order = (itemCount: number, notes = '') => ({
    body: {
      shippingAddress,
      notes,
      items: Array.from({ length: itemCount }, () => ({ productId: 'p', quantity: 1 })),
    },
  });

  it('accepts up to 100 items and 1000 characters of notes in an order', () => {
    expect(createOrderSchema.safeParse(order(100, 'x'.repeat(1000))).success).toBe(true);
    expect(createOrderSchema.safeParse(order(101)).success).toBe(false);
    expect(createOrderSchema.safeParse(order(1, 'x'.repeat(1001))).success).toBe(false);
  });

  it('accepts up to 500 items in a bulk inventory update', () => {
    const update = (length: number) => ({
      body: { items: Array.from({ length }, () => ({ sku: 'A', stock: 1 })) },
    });
    expect(bulkInventoryUpdateSchema.safeParse(update(500)).success).toBe(true);
    expect(bulkInventoryUpdateSchema.safeParse(update(501)).success).toBe(false);
  });
});
