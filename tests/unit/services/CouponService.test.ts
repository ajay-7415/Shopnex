import 'reflect-metadata';
import { CouponService } from '../../../src/application/services/CouponService';
import { ICouponRepository } from '../../../src/application/interfaces/ICouponRepository';
import { NotFoundError, ValidationError, ConflictError } from '../../../src/shared/errors/AppError';
import { ICoupon } from '../../../src/domain/entities/Coupon';

describe('CouponService (Unit Tests)', () => {
  let couponService: CouponService;
  const countCouponRedemptions = jest.fn();
  let mockCouponRepo: jest.Mocked<ICouponRepository>;

  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const pastDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const samplePercentageCoupon: ICoupon = {
    id: 'coupon-1',
    code: 'SAVE20',
    description: '20% off all orders',
    discountType: 'percentage',
    discountAmount: 20,
    minOrderAmount: 50,
    maxDiscountAmount: 30,
    startDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
    expiryDate: futureDate,
    usageLimit: 100,
    usedCount: 5,
    perUserLimit: 1,
    isActive: true,
    applicableCategories: [],
    applicableProducts: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const sampleFixedCoupon: ICoupon = {
    id: 'coupon-2',
    code: 'FLAT15',
    description: '$15 off orders',
    discountType: 'fixed',
    discountAmount: 15,
    minOrderAmount: 30,
    startDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
    expiryDate: futureDate,
    usageLimit: 50,
    usedCount: 0,
    perUserLimit: 1,
    isActive: true,
    applicableCategories: [],
    applicableProducts: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    mockCouponRepo = {
      findById: jest.fn(),
      findByCode: jest.fn(),
      findAll: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      incrementUsedCount: jest.fn(),
      decrementUsedCount: jest.fn(),
    };

    countCouponRedemptions.mockResolvedValue(0);
    couponService = new CouponService(mockCouponRepo, { countCouponRedemptions });
  });

  describe('createCoupon', () => {
    it('should create coupon successfully with valid parameters', async () => {
      mockCouponRepo.findByCode.mockResolvedValue(null);
      mockCouponRepo.create.mockResolvedValue(samplePercentageCoupon);

      const result = await couponService.createCoupon({
        code: 'SAVE20',
        discountType: 'percentage',
        discountAmount: 20,
        expiryDate: futureDate.toISOString(),
      });

      expect(result.code).toBe('SAVE20');
      expect(mockCouponRepo.create).toHaveBeenCalled();
    });

    it('should throw ConflictError if coupon code already exists', async () => {
      mockCouponRepo.findByCode.mockResolvedValue(samplePercentageCoupon);

      await expect(
        couponService.createCoupon({
          code: 'SAVE20',
          discountType: 'percentage',
          discountAmount: 20,
          expiryDate: futureDate.toISOString(),
        }),
      ).rejects.toThrow(ConflictError);
    });

    it('should throw ValidationError if percentage discount is invalid', async () => {
      mockCouponRepo.findByCode.mockResolvedValue(null);

      await expect(
        couponService.createCoupon({
          code: 'INVALID',
          discountType: 'percentage',
          discountAmount: 150,
          expiryDate: futureDate.toISOString(),
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('should throw ValidationError if expiryDate is before startDate', async () => {
      mockCouponRepo.findByCode.mockResolvedValue(null);

      await expect(
        couponService.createCoupon({
          code: 'EXPIRED',
          discountType: 'fixed',
          discountAmount: 10,
          startDate: futureDate.toISOString(),
          expiryDate: pastDate.toISOString(),
        }),
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('validateCoupon', () => {
    it('checks the signed-in customer against the per-customer limit', async () => {
      const orderRepo = { countCouponRedemptions: jest.fn().mockResolvedValue(1) };
      const service = new CouponService(mockCouponRepo, orderRepo);
      mockCouponRepo.findByCode.mockResolvedValue(samplePercentageCoupon);

      await expect(
        service.validateCoupon({ code: 'save20', cartSubtotal: 200 }, 'user-1'),
      ).rejects.toThrow('You have already used this coupon');
      expect(orderRepo.countCouponRedemptions).toHaveBeenCalledWith(
        'user-1',
        samplePercentageCoupon.code,
      );
    });

    it('skips the per-customer lookup when no user is given', async () => {
      const orderRepo = { countCouponRedemptions: jest.fn() };
      const service = new CouponService(mockCouponRepo, orderRepo);
      mockCouponRepo.findByCode.mockResolvedValue(samplePercentageCoupon);

      await service.validateCoupon({ code: 'SAVE20', cartSubtotal: 200 });
      expect(orderRepo.countCouponRedemptions).not.toHaveBeenCalled();
    });

    it('should calculate percentage discount correctly with cap', async () => {
      mockCouponRepo.findByCode.mockResolvedValue(samplePercentageCoupon);

      const result = await couponService.validateCoupon(
        {
          code: 'SAVE20',
          cartSubtotal: 200, // 20% of 200 is 40, but capped at 30
        },
        'user-1',
      );

      expect(result.valid).toBe(true);
      expect(result.discount).toBe(30);
      expect(result.finalTotal).toBe(170);
    });

    it('should calculate percentage discount correctly without exceeding cap', async () => {
      mockCouponRepo.findByCode.mockResolvedValue(samplePercentageCoupon);

      const result = await couponService.validateCoupon(
        {
          code: 'SAVE20',
          cartSubtotal: 100, // 20% of 100 is 20 (less than cap 30)
        },
        'user-1',
      );

      expect(result.valid).toBe(true);
      expect(result.discount).toBe(20);
      expect(result.finalTotal).toBe(80);
    });

    it('should calculate fixed discount correctly', async () => {
      mockCouponRepo.findByCode.mockResolvedValue(sampleFixedCoupon);

      const result = await couponService.validateCoupon(
        {
          code: 'FLAT15',
          cartSubtotal: 50,
        },
        'user-1',
      );

      expect(result.valid).toBe(true);
      expect(result.discount).toBe(15);
      expect(result.finalTotal).toBe(35);
    });

    it('should throw NotFoundError if coupon code does not exist', async () => {
      mockCouponRepo.findByCode.mockResolvedValue(null);

      await expect(
        couponService.validateCoupon(
          {
            code: 'NONEXISTENT',
            cartSubtotal: 100,
          },
          'user-1',
        ),
      ).rejects.toThrow(NotFoundError);
    });

    it('should throw ValidationError if coupon is inactive', async () => {
      mockCouponRepo.findByCode.mockResolvedValue({
        ...samplePercentageCoupon,
        isActive: false,
      });

      await expect(
        couponService.validateCoupon(
          {
            code: 'SAVE20',
            cartSubtotal: 100,
          },
          'user-1',
        ),
      ).rejects.toThrow(ValidationError);
    });

    it('should throw ValidationError if coupon is expired', async () => {
      mockCouponRepo.findByCode.mockResolvedValue({
        ...samplePercentageCoupon,
        expiryDate: pastDate,
      });

      await expect(
        couponService.validateCoupon(
          {
            code: 'SAVE20',
            cartSubtotal: 100,
          },
          'user-1',
        ),
      ).rejects.toThrow(ValidationError);
    });

    it('should throw ValidationError if usage limit reached', async () => {
      mockCouponRepo.findByCode.mockResolvedValue({
        ...samplePercentageCoupon,
        usageLimit: 10,
        usedCount: 10,
      });

      await expect(
        couponService.validateCoupon(
          {
            code: 'SAVE20',
            cartSubtotal: 100,
          },
          'user-1',
        ),
      ).rejects.toThrow(ValidationError);
    });

    it('refuses a coupon the user has already redeemed up to its limit', async () => {
      mockCouponRepo.findByCode.mockResolvedValue({ ...samplePercentageCoupon, perUserLimit: 2 });
      countCouponRedemptions.mockResolvedValue(2);

      await expect(
        couponService.validateCoupon({ code: 'save20', cartSubtotal: 200 }, 'user-1'),
      ).rejects.toThrow('at most 2 times');
      expect(countCouponRedemptions).toHaveBeenCalledWith('user-1', samplePercentageCoupon.code);
    });

    it('should throw ValidationError if subtotal is less than minimum order amount', async () => {
      mockCouponRepo.findByCode.mockResolvedValue(samplePercentageCoupon); // minOrderAmount is 50

      await expect(
        couponService.validateCoupon(
          {
            code: 'SAVE20',
            cartSubtotal: 30,
          },
          'user-1',
        ),
      ).rejects.toThrow(ValidationError);
    });

    it('previews a limited coupon on the matching items only', async () => {
      mockCouponRepo.findByCode.mockResolvedValue({
        ...samplePercentageCoupon,
        applicableProducts: ['shoe'],
      });

      const result = await couponService.validateCoupon({
        code: 'SAVE20',
        cartSubtotal: 100,
        items: [
          { productId: 'shoe', itemTotal: 40 },
          { productId: 'lamp', itemTotal: 60 },
        ],
      });
      expect(result).toMatchObject({ discount: 8, finalTotal: 92 });
    });

    it('says that a preview without items is only an estimate for a limited coupon', async () => {
      mockCouponRepo.findByCode.mockResolvedValue({
        ...samplePercentageCoupon,
        applicableProducts: ['shoe'],
      });

      const result = await couponService.validateCoupon({
        code: 'SAVE20',
        cartSubtotal: 100,
        itemProductIds: ['shoe', 'lamp'],
      });
      expect(result.message).toContain('send the items for the exact discount');
    });

    it('should enforce category applicability restrictions', async () => {
      mockCouponRepo.findByCode.mockResolvedValue({
        ...samplePercentageCoupon,
        applicableCategories: ['cat-shoes'],
      });

      await expect(
        couponService.validateCoupon(
          {
            code: 'SAVE20',
            cartSubtotal: 100,
            itemCategoryIds: ['cat-electronics'],
          },
          'user-1',
        ),
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('updateCoupon', () => {
    it('should update coupon properties', async () => {
      mockCouponRepo.findById.mockResolvedValue(samplePercentageCoupon);
      mockCouponRepo.update.mockResolvedValue({
        ...samplePercentageCoupon,
        description: 'Updated description',
      });

      const result = await couponService.updateCoupon('coupon-1', {
        description: 'Updated description',
      });

      expect(result.description).toBe('Updated description');
    });
  });

  describe('deleteCoupon', () => {
    it('should delete existing coupon', async () => {
      mockCouponRepo.findById.mockResolvedValue(samplePercentageCoupon);
      mockCouponRepo.delete.mockResolvedValue(true);

      const result = await couponService.deleteCoupon('coupon-1');
      expect(result).toBe(true);
    });
  });
});
