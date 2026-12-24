import { IOrder } from '../../src/domain/entities/Order';
import { FakeStripe } from './FakeStripe';
import { ShopParts } from './Shop';

interface Sabotage {
  /** Removes one protection from an otherwise unchanged shop. */
  remove: (parts: ShopParts, stripe: FakeStripe) => Partial<ShopParts>;
  /** The rule that must then break. */
  breaks: string;
}

/** `target` with some methods replaced. The original stays as it is. */
function override<T extends object>(target: T, methods: Partial<T>): T {
  return Object.assign(Object.create(target), methods);
}

/**
 * Protections that the checkout depends on. If the simulation did not notice that one is
 * missing, a clean run would prove nothing about it.
 */
export const sabotages: Record<string, Sabotage> = {
  'transactions that roll back': {
    remove: () => ({
      transactions: { run: (operation) => operation() },
      webhookReceipts: { processOnce: (_eventId, operation) => operation() },
    }),
    breaks: 'stock-not-conserved',
  },
  'idempotency keys at Stripe': {
    remove: (_parts, stripe) => {
      stripe.honoursIdempotencyKeys = false;
      return {};
    },
    breaks: 'refund-not-as-requested',
  },
  'the write that makes two requests for one order conflict': {
    remove: ({ orders }) => ({
      orders: override(orders, {
        update: (id: string, { checkoutRevision: _ignored, ...data }: Partial<IOrder>) =>
          Object.keys(data).length > 0 ? orders.update(id, data) : orders.findById(id),
      }),
    }),
    breaks: 'returned-too-many',
  },
};
