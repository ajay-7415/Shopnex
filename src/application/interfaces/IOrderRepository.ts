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
  /** Orders by this user that used the coupon code and were not cancelled. */
  countCouponRedemptions(userId: string, couponCode: string): Promise<number>;
  /** True when the user has a delivered order that contains the product. */
  hasDeliveredProduct(userId: string, productId: string): Promise<boolean>;
  countAll(): Promise<number>;
}
