import { OrderStatus } from '../../domain/enums/OrderStatus';
import { PaymentStatus } from '../../domain/enums/PaymentStatus';
import { IOrderItem, IShippingAddress, IOrderStatusHistory } from '../../domain/entities/Order';

export interface CreateOrderItemInput {
  productId: string;
  variantId?: string | null;
  quantity: number;
}

export interface CreateOrderDto {
  shippingAddress: IShippingAddress;
  paymentMethod: string;
  couponCode?: string | null;
  notes?: string | null;
  items?: CreateOrderItemInput[];
}

export interface UpdateOrderStatusDto {
  status: OrderStatus;
  trackingNumber?: string | null;
  comment?: string | null;
}

export interface CancelOrderDto {
  reason?: string;
}

export interface OrderQueryDto {
  page?: number;
  limit?: number;
  status?: OrderStatus;
  startDate?: string;
  endDate?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface OrderResponseDto {
  id: string;
  orderNumber: string;
  userId: string;
  items: IOrderItem[];
  shippingAddress: IShippingAddress;
  paymentMethod: string;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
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
