import { injectable, inject } from 'tsyringe';
import { ICouponRepository } from '../interfaces/ICouponRepository';
import { ICoupon } from '../../domain/entities/Coupon';
import {
  CreateCouponDto,
  UpdateCouponDto,
  ValidateCouponDto,
  CouponValidationResult,
} from '../dtos/coupon.dto';
import { NotFoundError, ConflictError, ValidationError } from '../../shared/errors/AppError';

@injectable()
export class CouponService {
  constructor(
    @inject('ICouponRepository')
    private couponRepository: ICouponRepository,
  ) {}

  async createCoupon(dto: CreateCouponDto): Promise<ICoupon> {
    const existing = await this.couponRepository.findByCode(dto.code);
    if (existing) {
      throw new ConflictError(`Coupon with code '${dto.code.toUpperCase()}' already exists`);
    }

    const expiryDate = new Date(dto.expiryDate);
    const startDate = dto.startDate ? new Date(dto.startDate) : new Date();

    if (expiryDate <= startDate) {
      throw new ValidationError('Expiry date must be after start date');
    }

    if (
      dto.discountType === 'percentage' &&
      (dto.discountAmount <= 0 || dto.discountAmount > 100)
    ) {
      throw new ValidationError('Percentage discount must be between 1 and 100');
    }

    return this.couponRepository.create({
      ...dto,
      code: dto.code.toUpperCase().trim(),
      startDate,
      expiryDate,
      usedCount: 0,
      isActive: dto.isActive !== undefined ? dto.isActive : true,
    });
  }

  async getCouponById(id: string): Promise<ICoupon> {
    const coupon = await this.couponRepository.findById(id);
    if (!coupon) {
      throw new NotFoundError('Coupon');
    }
    return coupon;
  }

  async getCouponByCode(code: string): Promise<ICoupon> {
    const coupon = await this.couponRepository.findByCode(code);
    if (!coupon) {
      throw new NotFoundError('Coupon');
    }
    return coupon;
  }

  async listCoupons(
    query: {
      page?: number;
      limit?: number;
      isActive?: boolean;
      search?: string;
      discountType?: string;
    } = {},
  ): Promise<{
    coupons: ICoupon[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const { coupons, total } = await this.couponRepository.findAll(
      {
        isActive: query.isActive,
        search: query.search,
        discountType: query.discountType,
      },
      { skip, limit, sort: { createdAt: -1 } },
    );

    return {
      coupons,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async updateCoupon(id: string, dto: UpdateCouponDto): Promise<ICoupon> {
    const existing = await this.couponRepository.findById(id);
    if (!existing) {
      throw new NotFoundError('Coupon');
    }

    if (
      dto.discountType === 'percentage' ||
      (existing.discountType === 'percentage' && dto.discountAmount !== undefined)
    ) {
      const amount =
        dto.discountAmount !== undefined ? dto.discountAmount : existing.discountAmount;
      if (amount <= 0 || amount > 100) {
        throw new ValidationError('Percentage discount must be between 1 and 100');
      }
    }

    const startDate = dto.startDate ? new Date(dto.startDate) : existing.startDate;
    const expiryDate = dto.expiryDate ? new Date(dto.expiryDate) : existing.expiryDate;

    if (startDate && expiryDate && expiryDate <= startDate) {
      throw new ValidationError('Expiry date must be after start date');
    }

    const updated = await this.couponRepository.update(id, {
      ...dto,
      startDate,
      expiryDate,
    });

    if (!updated) {
      throw new NotFoundError('Coupon');
    }
    return updated;
  }

  async deleteCoupon(id: string): Promise<boolean> {
    const existing = await this.couponRepository.findById(id);
    if (!existing) {
      throw new NotFoundError('Coupon');
    }
    return this.couponRepository.delete(id);
  }

  async validateCoupon(dto: ValidateCouponDto): Promise<CouponValidationResult> {
    const coupon = await this.couponRepository.findByCode(dto.code);
    if (!coupon) {
      throw new NotFoundError('Coupon');
    }

    if (!coupon.isActive) {
      throw new ValidationError('This coupon is currently inactive');
    }

    const now = new Date();
    if (coupon.startDate && now < new Date(coupon.startDate)) {
      throw new ValidationError('This coupon is not yet active');
    }

    if (now > new Date(coupon.expiryDate)) {
      throw new ValidationError('This coupon has expired');
    }

    if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) {
      throw new ValidationError('This coupon has reached its maximum usage limit');
    }

    if (coupon.minOrderAmount && dto.cartSubtotal < coupon.minOrderAmount) {
      throw new ValidationError(
        `Order subtotal must be at least $${coupon.minOrderAmount.toFixed(2)} to use this coupon`,
      );
    }

    // Category restriction check
    if (
      coupon.applicableCategories &&
      coupon.applicableCategories.length > 0 &&
      dto.itemCategoryIds &&
      dto.itemCategoryIds.length > 0
    ) {
      const hasMatchingCategory = dto.itemCategoryIds.some((catId) =>
        coupon.applicableCategories!.includes(catId),
      );
      if (!hasMatchingCategory) {
        throw new ValidationError('This coupon is not applicable to the items in your cart');
      }
    }

    // Product restriction check
    if (
      coupon.applicableProducts &&
      coupon.applicableProducts.length > 0 &&
      dto.itemProductIds &&
      dto.itemProductIds.length > 0
    ) {
      const hasMatchingProduct = dto.itemProductIds.some((prodId) =>
        coupon.applicableProducts!.includes(prodId),
      );
      if (!hasMatchingProduct) {
        throw new ValidationError('This coupon is not applicable to the products in your cart');
      }
    }

    let discount = 0;
    if (coupon.discountType === 'percentage') {
      discount = (dto.cartSubtotal * coupon.discountAmount) / 100;
      if (coupon.maxDiscountAmount && discount > coupon.maxDiscountAmount) {
        discount = coupon.maxDiscountAmount;
      }
    } else {
      discount = coupon.discountAmount;
    }

    // Discount cannot exceed subtotal
    discount = Math.min(discount, dto.cartSubtotal);
    discount = Math.round(discount * 100) / 100;
    const finalTotal = Math.max(0, Math.round((dto.cartSubtotal - discount) * 100) / 100);

    return {
      valid: true,
      coupon,
      discount,
      finalTotal,
      message: 'Coupon applied successfully',
    };
  }

  async recordUsage(code: string): Promise<ICoupon> {
    const coupon = await this.couponRepository.findByCode(code);
    if (!coupon) {
      throw new NotFoundError('Coupon');
    }
    const updated = await this.couponRepository.incrementUsedCount(coupon.id);
    return updated || coupon;
  }
}
