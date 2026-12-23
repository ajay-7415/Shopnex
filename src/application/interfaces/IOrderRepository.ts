import { IOrder } from '../../domain/entities/Order';
import { OrderQueryDto } from '../dtos/order.dto';

export interface IOrderRepository {
  create(data: Partial<IOrder>): Promise<IOrder>;
  findById(id: string): Promise<IOrder | null>;
  findByOrderNumber(orderNumber: string): Promise<IOrder | null>;
  findByUserId(userId: string, query: OrderQueryDto): Promise<{ orders: IOrder[]; total: number }>;
  findAll(query: OrderQueryDto): Promise<{ orders: IOrder[]; total: number }>;
  update(id: string, data: Partial<IOrder>): Promise<IOrder | null>;
  countByUserId(userId: string): Promise<number>;
  /** Counts the user's orders with this coupon in any letter case, leaving out cancelled ones. */
  countCouponRedemptions(userId: string, couponCode: string): Promise<number>;
  /** Ids, in ascending order, of pending online orders that are still unpaid. */
  findUnpaidOnlineIds(placedBefore: Date, limit: number, afterId?: string): Promise<string[]>;
  /** True when the user has a delivered order that contains the product. */
  hasDeliveredProduct(userId: string, productId: string): Promise<boolean>;
  countAll(): Promise<number>;
}
