import { DiscountType, ICoupon } from '../../domain/entities/Coupon';
import { CouponLine } from '../../domain/services/OrderPricingCalculator';

export interface CreateCouponDto {
  code: string;
  description?: string;
  discountType: DiscountType;
  discountAmount: number;
  minOrderAmount?: number;
  maxDiscountAmount?: number;
  startDate?: string | Date;
  expiryDate: string | Date;
  usageLimit?: number;
  perUserLimit?: number;
  isActive?: boolean;
  applicableCategories?: string[];
  applicableProducts?: string[];
}

export interface UpdateCouponDto {
  description?: string;
  discountType?: DiscountType;
  discountAmount?: number;
  minOrderAmount?: number;
  maxDiscountAmount?: number | null;
  startDate?: string | Date;
  expiryDate?: string | Date;
  usageLimit?: number | null;
  perUserLimit?: number | null;
  isActive?: boolean;
  applicableCategories?: string[];
  applicableProducts?: string[];
}

export interface ValidateCouponDto {
  code: string;
  cartSubtotal: number;
  itemCategoryIds?: string[];
  itemProductIds?: string[];
  /** Without them, a limited coupon can only be previewed as if every item qualified. */
  items?: CouponLine[];
}

export interface CouponValidationResult {
  valid: boolean;
  coupon: ICoupon;
  discount: number;
  finalTotal: number;
  message?: string;
}
