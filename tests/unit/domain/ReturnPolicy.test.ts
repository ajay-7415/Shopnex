import { ReturnPolicy } from '../../../src/domain/services/ReturnPolicy';
import { OrderStatus } from '../../../src/domain/enums/OrderStatus';
import { PaymentStatus } from '../../../src/domain/enums/PaymentStatus';
import { IOrder } from '../../../src/domain/entities/Order';
import { ReturnStatus } from '../../../src/domain/entities/ReturnRequest';

const DAY = 24 * 60 * 60 * 1000;

function deliveredOrder(overrides: Partial<IOrder> = {}, deliveredDaysAgo = 3): IOrder {
  return {
    id: 'o1',
    orderNumber: 'ORD-1',
    userId: 'u1',
    items: [
      {
        productId: 'p1',
        variantId: null,
        name: 'Mug',
        sku: 'MUG',
        price: 10,
        quantity: 3,
        itemTotal: 30,
      },
      {
        productId: 'p2',
        variantId: 'v1',
        name: 'Tee',
        sku: 'TEE-M',
        price: 20,
        quantity: 1,
        itemTotal: 20,
      },
    ],
    shippingAddress: {} as IOrder['shippingAddress'],
    paymentMethod: 'stripe',
    paymentStatus: PaymentStatus.PAID,
    orderStatus: OrderStatus.DELIVERED,
    subtotal: 50,
    discount: 5,
    shippingFee: 0,
    tax: 3.6,
    totalAmount: 48.6,
    statusHistory: [
      { status: OrderStatus.PENDING, changedAt: new Date(Date.now() - 10 * DAY) },
      { status: OrderStatus.DELIVERED, changedAt: new Date(Date.now() - deliveredDaysAgo * DAY) },
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as IOrder;
}

describe('ReturnPolicy', () => {
  describe('assertEligible', () => {
    it('accepts a delivered order inside the window', () => {
      expect(() => ReturnPolicy.assertEligible(deliveredOrder())).not.toThrow();
    });

    it('rejects an order that has not been delivered', () => {
      expect(() =>
        ReturnPolicy.assertEligible(deliveredOrder({ orderStatus: OrderStatus.SHIPPED })),
      ).toThrow('Only delivered orders can be returned');
    });

    it('rejects an order delivered more than 30 days ago', () => {
      expect(() => ReturnPolicy.assertEligible(deliveredOrder({}, 31))).toThrow(/within 30 days/);
    });
  });

  describe('buildItems', () => {
    it('shares the order discount across returned lines by value', () => {
      const items = ReturnPolicy.buildItems(
        deliveredOrder(),
        [{ productId: 'p1', quantity: 2 }],
        [],
      );
      // 2 x 10 = 20 of a 50 subtotal carries 40% of the 5 discount.
      expect(items).toEqual([
        expect.objectContaining({ productId: 'p1', quantity: 2, unitPrice: 10, refundAmount: 18 }),
      ]);
    });

    it('takes the discount only from the items the coupon reduced', () => {
      const order = deliveredOrder();
      order.items[0].discount = 0;
      order.items[1].discount = 5;

      const items = ReturnPolicy.buildItems(
        order,
        [
          { productId: 'p1', quantity: 2 },
          { productId: 'p2', variantId: 'v1', quantity: 1 },
        ],
        [],
      );
      expect(items.map((item) => item.refundAmount)).toEqual([20, 15]);
    });

    it('never refunds more than the customer paid for the whole order', () => {
      const items = ReturnPolicy.buildItems(
        deliveredOrder(),
        [
          { productId: 'p1', quantity: 3 },
          { productId: 'p2', variantId: 'v1', quantity: 1 },
        ],
        [],
      );
      expect(ReturnPolicy.totalRefund(items)).toBe(45);
    });

    it('matches variants exactly', () => {
      expect(() =>
        ReturnPolicy.buildItems(deliveredOrder(), [{ productId: 'p2', quantity: 1 }], []),
      ).toThrow('not part of this order');
    });

    it('counts quantity already claimed by open returns', () => {
      const earlier = [
        {
          status: ReturnStatus.APPROVED,
          items: [{ productId: 'p1', variantId: null, quantity: 2 }],
        },
        {
          status: ReturnStatus.REJECTED,
          items: [{ productId: 'p1', variantId: null, quantity: 3 }],
        },
      ] as never;

      expect(() =>
        ReturnPolicy.buildItems(deliveredOrder(), [{ productId: 'p1', quantity: 2 }], earlier),
      ).toThrow("You can return at most 1 of 'Mug'");
      expect(
        ReturnPolicy.buildItems(deliveredOrder(), [{ productId: 'p1', quantity: 1 }], earlier),
      ).toHaveLength(1);
    });

    it('rejects an empty or duplicated list', () => {
      expect(() => ReturnPolicy.buildItems(deliveredOrder(), [], [])).toThrow(/at least one/);
      expect(() =>
        ReturnPolicy.buildItems(
          deliveredOrder(),
          [
            { productId: 'p1', quantity: 1 },
            { productId: 'p1', quantity: 1 },
          ],
          [],
        ),
      ).toThrow(/only once/);
    });

    it('handles an order with no discount', () => {
      const items = ReturnPolicy.buildItems(
        deliveredOrder({ discount: 0 }),
        [{ productId: 'p1', quantity: 1 }],
        [],
      );
      expect(items[0].refundAmount).toBe(10);
    });
  });

  describe('assertTransition', () => {
    it.each([
      [ReturnStatus.REQUESTED, ReturnStatus.APPROVED],
      [ReturnStatus.REQUESTED, ReturnStatus.REJECTED],
      [ReturnStatus.REQUESTED, ReturnStatus.CANCELLED],
      [ReturnStatus.APPROVED, ReturnStatus.RECEIVED],
      [ReturnStatus.RECEIVED, ReturnStatus.REFUNDED],
    ])('allows %s → %s', (from, to) => {
      expect(() => ReturnPolicy.assertTransition(from, to)).not.toThrow();
    });

    it.each([
      [ReturnStatus.REQUESTED, ReturnStatus.REFUNDED],
      [ReturnStatus.APPROVED, ReturnStatus.CANCELLED],
      [ReturnStatus.REFUNDED, ReturnStatus.RECEIVED],
      [ReturnStatus.REJECTED, ReturnStatus.APPROVED],
    ])('refuses %s → %s', (from, to) => {
      expect(() => ReturnPolicy.assertTransition(from, to)).toThrow('cannot move');
    });
  });
});
