/**
 * A customer's request to send back items from a delivered order.
 *
 * REQUESTED → APPROVED → RECEIVED → REFUNDED
 *     ↘ REJECTED      ↘ (customer) CANCELLED while still REQUESTED
 */
export enum ReturnStatus {
  REQUESTED = 'REQUESTED',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  RECEIVED = 'RECEIVED',
  REFUNDED = 'REFUNDED',
  CANCELLED = 'CANCELLED',
}

export enum ReturnReason {
  DAMAGED = 'DAMAGED',
  WRONG_ITEM = 'WRONG_ITEM',
  NOT_AS_DESCRIBED = 'NOT_AS_DESCRIBED',
  NO_LONGER_NEEDED = 'NO_LONGER_NEEDED',
  OTHER = 'OTHER',
}

export interface IReturnItem {
  productId: string;
  variantId: string | null;
  name: string;
  sku: string;
  unitPrice: number;
  quantity: number;
  /** What the customer gets back for this line, after their share of the order discount. */
  refundAmount: number;
}

export interface IReturnStatusChange {
  status: ReturnStatus;
  note: string | null;
  changedAt: Date;
}

export interface IReturnRequest {
  id: string;
  returnNumber: string;
  orderId: string;
  orderNumber: string;
  userId: string;
  items: IReturnItem[];
  reason: ReturnReason;
  customerNote: string | null;
  status: ReturnStatus;
  /** Sum of the item refunds. */
  refundAmount: number;
  refundMethod: 'stripe' | 'manual' | null;
  refundReference: string | null;
  restocked: boolean;
  statusHistory: IReturnStatusChange[];
  createdAt: Date;
  updatedAt: Date;
}
