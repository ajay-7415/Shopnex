import { IOrder } from '../entities/Order';
import { OrderStatus } from '../enums/OrderStatus';
import { IReturnItem, IReturnRequest, ReturnStatus } from '../entities/ReturnRequest';
import { ValidationError } from '../../shared/errors/AppError';

export interface RequestedReturnLine {
  productId: string;
  variantId?: string | null;
  quantity: number;
}

const ALLOWED_TRANSITIONS: Record<ReturnStatus, ReturnStatus[]> = {
  [ReturnStatus.REQUESTED]: [ReturnStatus.APPROVED, ReturnStatus.REJECTED, ReturnStatus.CANCELLED],
  [ReturnStatus.APPROVED]: [ReturnStatus.RECEIVED],
  [ReturnStatus.RECEIVED]: [ReturnStatus.REFUNDED],
  [ReturnStatus.REJECTED]: [],
  [ReturnStatus.REFUNDED]: [],
  [ReturnStatus.CANCELLED]: [],
};

/** Statuses that still hold quantity against the order. */
const OPEN_STATUSES = new Set([
  ReturnStatus.REQUESTED,
  ReturnStatus.APPROVED,
  ReturnStatus.RECEIVED,
  ReturnStatus.REFUNDED,
]);

const lineKey = (productId: string, variantId?: string | null) => `${productId}:${variantId ?? ''}`;
const toCents = (amount: number) => Math.round(amount * 100);

/**
 * Pure rules for returns: who can return what, when, and for how much.
 */
export class ReturnPolicy {
  static readonly RETURN_WINDOW_DAYS = 30;

  /** When the order was delivered, from its status history. */
  static deliveredAt(order: IOrder): Date | null {
    const entry = [...order.statusHistory]
      .reverse()
      .find((change) => change.status === OrderStatus.DELIVERED);
    return entry ? new Date(entry.changedAt) : null;
  }

  static assertEligible(order: IOrder, now = new Date()): void {
    if (order.orderStatus !== OrderStatus.DELIVERED) {
      throw new ValidationError('Only delivered orders can be returned');
    }
    const delivered = ReturnPolicy.deliveredAt(order) ?? new Date(order.updatedAt);
    const deadline = delivered.getTime() + ReturnPolicy.RETURN_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    if (now.getTime() > deadline) {
      throw new ValidationError(
        `Returns are accepted within ${ReturnPolicy.RETURN_WINDOW_DAYS} days of delivery`,
      );
    }
  }

  /**
   * Builds the return lines, checking each against what was ordered minus what
   * earlier open returns already claimed. Each line gives back its own part of the
   * order discount, so the total refund never exceeds what the customer paid for
   * those items. Older orders did not record it per line and share it by value.
   */
  static buildItems(
    order: IOrder,
    requested: RequestedReturnLine[],
    earlierReturns: Pick<IReturnRequest, 'items' | 'status'>[],
  ): IReturnItem[] {
    if (requested.length === 0) {
      throw new ValidationError('Choose at least one item to return');
    }

    const alreadyClaimed = new Map<string, number>();
    for (const earlier of earlierReturns) {
      if (!OPEN_STATUSES.has(earlier.status)) continue;
      for (const item of earlier.items) {
        const key = lineKey(item.productId, item.variantId);
        alreadyClaimed.set(key, (alreadyClaimed.get(key) ?? 0) + item.quantity);
      }
    }

    const seen = new Set<string>();
    const subtotalCents = toCents(order.subtotal);
    const discountCents = toCents(order.discount ?? 0);

    return requested.map((line) => {
      const key = lineKey(line.productId, line.variantId);
      if (seen.has(key)) {
        throw new ValidationError('Each item can appear only once in a return');
      }
      seen.add(key);

      const ordered = order.items.find((item) => lineKey(item.productId, item.variantId) === key);
      if (!ordered) {
        throw new ValidationError(`Item ${line.productId} is not part of this order`);
      }
      const available = ordered.quantity - (alreadyClaimed.get(key) ?? 0);
      if (line.quantity < 1 || line.quantity > available) {
        throw new ValidationError(
          `You can return at most ${Math.max(available, 0)} of '${ordered.name}'`,
        );
      }

      const grossCents = toCents(ordered.price) * line.quantity;
      const sharedByValue = subtotalCents > 0 ? (discountCents * grossCents) / subtotalCents : 0;
      const discountShare = Math.round(
        ordered.discount === undefined
          ? sharedByValue
          : (toCents(ordered.discount) * line.quantity) / ordered.quantity,
      );
      return {
        productId: ordered.productId,
        variantId: ordered.variantId ?? null,
        name: ordered.name,
        sku: ordered.sku,
        unitPrice: ordered.price,
        quantity: line.quantity,
        refundAmount: Math.max(0, grossCents - discountShare) / 100,
      };
    });
  }

  static totalRefund(items: IReturnItem[]): number {
    return items.reduce((sum, item) => sum + toCents(item.refundAmount), 0) / 100;
  }

  static assertTransition(from: ReturnStatus, to: ReturnStatus): void {
    if (!ALLOWED_TRANSITIONS[from].includes(to)) {
      throw new ValidationError(`A return that is ${from} cannot move to ${to}`);
    }
  }
}
