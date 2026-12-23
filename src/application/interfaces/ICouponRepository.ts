import { ICoupon } from '../../domain/entities/Coupon';

export interface ICouponRepository {
  findById(id: string): Promise<ICoupon | null>;
  findByCode(code: string): Promise<ICoupon | null>;
  findAll(
    filter?: Record<string, any>,
    options?: { skip?: number; limit?: number; sort?: any },
  ): Promise<{ coupons: ICoupon[]; total: number }>;
  create(couponData: Partial<ICoupon>): Promise<ICoupon>;
  update(id: string, couponData: Partial<ICoupon>): Promise<ICoupon | null>;
  delete(id: string): Promise<boolean>;
  /** Gives back one redemption, for an order that was cancelled. */
  decrementUsedCount(code: string): Promise<void>;
  incrementUsedCount(id: string): Promise<ICoupon | null>;
}
