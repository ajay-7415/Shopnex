import { ICoupon } from '../entities/Coupon';
import { ValidationError } from '../../shared/errors/AppError';

export interface OrderPricingResult {
  shippingFee: number;
  tax: number;
  totalAmount: number;
}

export interface CouponLine {
  productId: string;
  categoryId?: string | null;
  itemTotal: number;
}

const toCents = (amount: number) => Math.round(amount * 100);

/**
 * Domain service encapsulating pure calculation and validation rules
 * for e-commerce order pricing, discounts, taxes, and shipping fees.
 */
export class OrderPricingCalculator {
  private static readonly TAX_RATE = 0.08;
  private static readonly FREE_SHIPPING_THRESHOLD = 100.0;
  private static readonly STANDARD_SHIPPING_FEE = 10.0;

  /**
   * Validate coupon active status, start/expiry dates, min order amount, and usage limits.
   * `userRedemptions` is how many live orders this customer already placed with the coupon.
   */
  public static validateCoupon(
    coupon: ICoupon | null,
    subtotal: number,
    categoryIds: readonly string[] = [],
    productIds: readonly string[] = [],
    userRedemptions = 0,
  ): asserts coupon is ICoupon {
    if (!coupon || !coupon.isActive) {
      throw new ValidationError('Invalid or inactive coupon code');
    }

    const now = new Date();
    if (coupon.startDate && now < new Date(coupon.startDate)) {
      throw new ValidationError('Coupon is not yet active');
    }

    if (now > new Date(coupon.expiryDate)) {
      throw new ValidationError('Coupon code has expired');
    }

    if (coupon.minOrderAmount && subtotal < coupon.minOrderAmount) {
      throw new ValidationError(
        `Coupon requires a minimum order amount of $${coupon.minOrderAmount}`,
      );
    }

    if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) {
      throw new ValidationError('Coupon usage limit reached');
    }

    if (coupon.perUserLimit && userRedemptions >= coupon.perUserLimit) {
      throw new ValidationError(
        coupon.perUserLimit === 1
          ? 'You have already used this coupon'
          : `You can use this coupon at most ${coupon.perUserLimit} times`,
      );
    }

    if (
      coupon.applicableCategories?.length &&
      !coupon.applicableCategories.some((id) => categoryIds.includes(id))
    ) {
      throw new ValidationError('This coupon is not applicable to the categories in your cart');
    }
    if (
      coupon.applicableProducts?.length &&
      !coupon.applicableProducts.some((id) => productIds.includes(id))
    ) {
      throw new ValidationError('This coupon is not applicable to the products in your cart');
    }
  }

  /**
   * Calculate discount amount from a validated percentage or fixed coupon.
   */
  public static calculateCouponDiscount(coupon: ICoupon, subtotal: number): number {
    let discount = 0;

    if (coupon.discountType === 'percentage') {
      discount = Number(((subtotal * coupon.discountAmount) / 100).toFixed(2));
      if (coupon.maxDiscountAmount && discount > coupon.maxDiscountAmount) {
        discount = coupon.maxDiscountAmount;
      }
    } else {
      discount = Math.min(subtotal, coupon.discountAmount);
    }

    return Number(Math.min(discount, subtotal).toFixed(2));
  }

  /**
   * The coupon discount, and each line's part of it in the order of `lines`. A coupon limited to
   * products or categories reduces only the lines it names, never the rest of the order.
   */
  public static shareCouponDiscount(
    coupon: ICoupon,
    lines: readonly CouponLine[],
  ): { total: number; perLine: number[] } {
    const eligibleCents = lines.map((line) =>
      this.appliesTo(coupon, line) ? toCents(line.itemTotal) : null,
    );
    if (eligibleCents.every((cents) => cents === null)) {
      throw new ValidationError('This coupon is not applicable to the items in your cart');
    }

    const totalCents = eligibleCents.reduce<number>((sum, cents) => sum + (cents ?? 0), 0);
    const discountCents = toCents(this.calculateCouponDiscount(coupon, totalCents / 100));
    // Rounding the running total instead of each line keeps the sum exact to the cent.
    const discountUpTo = (cents: number) =>
      totalCents > 0 ? Math.round((discountCents * cents) / totalCents) : 0;
    let runningCents = 0;
    const perLine = eligibleCents.map((cents) => {
      const before = discountUpTo(runningCents);
      runningCents += cents ?? 0;
      return (discountUpTo(runningCents) - before) / 100;
    });
    return { total: discountCents / 100, perLine };
  }

  private static appliesTo(coupon: ICoupon, line: CouponLine): boolean {
    const { applicableProducts: products, applicableCategories: categories } = coupon;
    return (
      (!products?.length || products.includes(line.productId)) &&
      (!categories?.length || (!!line.categoryId && categories.includes(line.categoryId)))
    );
  }

  /**
   * Calculate shipping fee, sales tax, and final order total amount.
   */
  public static calculateOrderPricing(subtotal: number, discount: number): OrderPricingResult {
    const shippingFee = subtotal >= this.FREE_SHIPPING_THRESHOLD ? 0 : this.STANDARD_SHIPPING_FEE;
    const taxableAmount = Math.max(0, subtotal - discount);
    const tax = Number((taxableAmount * this.TAX_RATE).toFixed(2));
    const totalAmount = Number((taxableAmount + shippingFee + tax).toFixed(2));

    return {
      shippingFee,
      tax,
      totalAmount,
    };
  }

  /**
   * Calculate line item total price rounded to 2 decimals.
   */
  public static calculateItemTotal(price: number, quantity: number): number {
    return Number((price * quantity).toFixed(2));
  }
}
