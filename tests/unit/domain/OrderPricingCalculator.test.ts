import { OrderPricingCalculator } from '../../../src/domain/services/OrderPricingCalculator';
import { ICoupon } from '../../../src/domain/entities/Coupon';
import { ValidationError } from '../../../src/shared/errors/AppError';

describe('OrderPricingCalculator (Domain Service Unit Tests)', () => {
  const baseCoupon: ICoupon = {
    id: 'coupon-1',
    code: 'SAVE10',
    description: '10% discount',
    discountType: 'percentage',
    discountAmount: 10,
    minOrderAmount: 50,
    maxDiscountAmount: 30,
    expiryDate: new Date('2030-01-01'),
    startDate: new Date('2020-01-01'),
    usageLimit: 100,
    usedCount: 5,
    perUserLimit: 1,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  describe('validateCoupon', () => {
    it('allows a customer below the per-customer limit', () => {
      expect(() =>
        OrderPricingCalculator.validateCoupon({ ...baseCoupon, perUserLimit: 2 }, 100, [], [], 1),
      ).not.toThrow();
    });

    it('rejects a customer who reached a one-per-customer limit', () => {
      expect(() => OrderPricingCalculator.validateCoupon(baseCoupon, 100, [], [], 1)).toThrow(
        'You have already used this coupon',
      );
    });

    it('names the limit when it allows more than one use', () => {
      expect(() =>
        OrderPricingCalculator.validateCoupon({ ...baseCoupon, perUserLimit: 3 }, 100, [], [], 3),
      ).toThrow('You can use this coupon at most 3 times');
    });

    it('should throw ValidationError if coupon is null', () => {
      expect(() => OrderPricingCalculator.validateCoupon(null, 100)).toThrow(ValidationError);
      expect(() => OrderPricingCalculator.validateCoupon(null, 100)).toThrow(
        'Invalid or inactive coupon code',
      );
    });

    it('should throw ValidationError if coupon is inactive', () => {
      const coupon = { ...baseCoupon, isActive: false };
      expect(() => OrderPricingCalculator.validateCoupon(coupon, 100)).toThrow(ValidationError);
    });

    it('should throw ValidationError if coupon has not started yet', () => {
      const futureDate = new Date(Date.now() + 100000);
      const coupon = { ...baseCoupon, startDate: futureDate };
      expect(() => OrderPricingCalculator.validateCoupon(coupon, 100)).toThrow(
        'Coupon is not yet active',
      );
    });

    it('should throw ValidationError if coupon has expired', () => {
      const pastDate = new Date(Date.now() - 100000);
      const coupon = { ...baseCoupon, expiryDate: pastDate };
      expect(() => OrderPricingCalculator.validateCoupon(coupon, 100)).toThrow(
        'Coupon code has expired',
      );
    });

    it('should throw ValidationError if subtotal is below minOrderAmount', () => {
      expect(() => OrderPricingCalculator.validateCoupon(baseCoupon, 30)).toThrow(
        'Coupon requires a minimum order amount of $50',
      );
    });

    it('should throw ValidationError if coupon usage limit is reached', () => {
      const coupon = { ...baseCoupon, usageLimit: 10, usedCount: 10 };
      expect(() => OrderPricingCalculator.validateCoupon(coupon, 100)).toThrow(
        'Coupon usage limit reached',
      );
    });

    it('should pass validation for a healthy, active coupon with sufficient subtotal', () => {
      expect(() => OrderPricingCalculator.validateCoupon(baseCoupon, 100)).not.toThrow();
    });
  });

  describe('calculateCouponDiscount', () => {
    it('should calculate percentage discount correctly', () => {
      const discount = OrderPricingCalculator.calculateCouponDiscount(baseCoupon, 100);
      expect(discount).toBe(10);
    });

    it('should cap percentage discount at maxDiscountAmount', () => {
      const discount = OrderPricingCalculator.calculateCouponDiscount(baseCoupon, 500);
      expect(discount).toBe(30);
    });

    it('should calculate fixed amount discount correctly', () => {
      const fixedCoupon: ICoupon = {
        ...baseCoupon,
        discountType: 'fixed',
        discountAmount: 25,
      };
      const discount = OrderPricingCalculator.calculateCouponDiscount(fixedCoupon, 100);
      expect(discount).toBe(25);
    });

    it('should cap fixed discount to subtotal if discount exceeds subtotal', () => {
      const fixedCoupon: ICoupon = {
        ...baseCoupon,
        discountType: 'fixed',
        discountAmount: 50,
      };
      const discount = OrderPricingCalculator.calculateCouponDiscount(fixedCoupon, 40);
      expect(discount).toBe(40);
    });
  });

  describe('calculateOrderPricing', () => {
    it('should provide free shipping for orders of $100 or more', () => {
      const pricing = OrderPricingCalculator.calculateOrderPricing(100, 10);
      expect(pricing.shippingFee).toBe(0);
      // Taxable: 90. Tax: 90 * 0.08 = 7.2. Total: 90 + 0 + 7.2 = 97.2
      expect(pricing.tax).toBe(7.2);
      expect(pricing.totalAmount).toBe(97.2);
    });

    it('should charge $10 shipping for orders under $100', () => {
      const pricing = OrderPricingCalculator.calculateOrderPricing(80, 0);
      expect(pricing.shippingFee).toBe(10);
      // Taxable: 80. Tax: 80 * 0.08 = 6.4. Total: 80 + 10 + 6.4 = 96.4
      expect(pricing.tax).toBe(6.4);
      expect(pricing.totalAmount).toBe(96.4);
    });

    it('should handle full discount without negative taxable amount', () => {
      const pricing = OrderPricingCalculator.calculateOrderPricing(50, 60);
      expect(pricing.shippingFee).toBe(10);
      expect(pricing.tax).toBe(0);
      expect(pricing.totalAmount).toBe(10);
    });
  });

  describe('shareCouponDiscount', () => {
    const half: ICoupon = { ...baseCoupon, discountAmount: 50, maxDiscountAmount: undefined };
    const lines = [
      { productId: 'mug', categoryId: 'kitchen', itemTotal: 30 },
      { productId: 'lamp', categoryId: 'home', itemTotal: 70 },
    ];

    it.each([
      ['an unlimited coupon', {}, [15, 35]],
      ['a coupon for one product', { applicableProducts: ['mug'] }, [15, 0]],
      ['a coupon for one category', { applicableCategories: ['home'] }, [0, 35]],
    ])('shares %s over the lines it applies to', (_name, limits, perLine) => {
      expect(OrderPricingCalculator.shareCouponDiscount({ ...half, ...limits }, lines)).toEqual({
        total: perLine[0] + perLine[1],
        perLine,
      });
    });

    it('caps a fixed discount at the value of the matching items', () => {
      const coupon: ICoupon = {
        ...half,
        discountType: 'fixed',
        applicableProducts: ['mug'],
      };
      expect(OrderPricingCalculator.shareCouponDiscount(coupon, lines).total).toBe(30);
    });

    it('refuses a coupon whose product and category match only on different items', () => {
      const coupon = { ...half, applicableProducts: ['mug'], applicableCategories: ['home'] };
      expect(() => OrderPricingCalculator.shareCouponDiscount(coupon, lines)).toThrow(
        'not applicable to the items in your cart',
      );
    });

    it('loses no cent when the discount does not divide evenly', () => {
      const thirds = ['a', 'b', 'c'].map((productId) => ({ productId, itemTotal: 5 }));
      const coupon: ICoupon = { ...half, discountType: 'fixed', discountAmount: 10 };
      expect(OrderPricingCalculator.shareCouponDiscount(coupon, thirds)).toEqual({
        total: 10,
        perLine: [3.33, 3.34, 3.33],
      });
    });
  });

  describe('calculateItemTotal', () => {
    it('should calculate item total with rounded decimal precision', () => {
      expect(OrderPricingCalculator.calculateItemTotal(19.99, 3)).toBe(59.97);
      expect(OrderPricingCalculator.calculateItemTotal(10.5, 2)).toBe(21.0);
    });
  });
});
