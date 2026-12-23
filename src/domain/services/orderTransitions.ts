import { OrderStatus } from '../enums/OrderStatus';

/**
 * Statuses an admin may move an order to. Orders only move forward, and only a
 * recorded refund can make one REFUNDED. Cancelling a refunded order is how its
 * stock is returned to sale.
 */
const NEXT_STATUSES: Record<OrderStatus, readonly OrderStatus[]> = {
  [OrderStatus.PENDING]: [
    OrderStatus.PROCESSING,
    OrderStatus.SHIPPED,
    OrderStatus.DELIVERED,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.PROCESSING]: [OrderStatus.SHIPPED, OrderStatus.DELIVERED, OrderStatus.CANCELLED],
  [OrderStatus.SHIPPED]: [OrderStatus.DELIVERED, OrderStatus.CANCELLED],
  [OrderStatus.REFUNDED]: [OrderStatus.CANCELLED],
  [OrderStatus.DELIVERED]: [],
  [OrderStatus.CANCELLED]: [],
};

export function isFinalStatus(status: OrderStatus): boolean {
  return NEXT_STATUSES[status].length === 0;
}

/** Repeating the current status is allowed, to add a comment or tracking number. */
export function canChangeStatus(from: OrderStatus, to: OrderStatus): boolean {
  return !isFinalStatus(from) && (from === to || NEXT_STATUSES[from].includes(to));
}
