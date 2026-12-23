import { OrderStatus } from '../enums/OrderStatus';
import { PaymentStatus } from '../enums/PaymentStatus';

export interface IOrderItem {
  productId: string;
  variantId?: string | null;
  name: string;
  sku: string;
  price: number;
  quantity: number;
  image?: string;
  itemTotal: number;
  /** This line's part of the order discount. Missing on orders placed before it was recorded. */
  discount?: number;
}

export interface IShippingAddress {
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface IOrderStatusHistory {
  status: OrderStatus;
  comment?: string;
  changedAt: Date;
}

export interface IOrder {
  id: string;
  orderNumber: string;
  userId: string;
  items: IOrderItem[];
  shippingAddress: IShippingAddress;
  paymentMethod: string;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  /** Rewritten by checkout and return requests, so that simultaneous ones conflict and retry. */
  checkoutRevision?: string;
  subtotal: number;
  discount: number;
  couponCode?: string | null;
  shippingFee: number;
  tax: number;
  totalAmount: number;
  trackingNumber?: string | null;
  notes?: string | null;
  statusHistory: IOrderStatusHistory[];
  createdAt: Date;
  updatedAt: Date;
}
