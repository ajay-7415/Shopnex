import mongoose from 'mongoose';
import {
  seedCategories,
  seedProducts,
  seedUsers,
  seedCoupons,
} from '../../src/infrastructure/database/seeds/seedData';
import { runSeed } from '../../src/infrastructure/database/seeds/seed';
import { CategoryModel } from '../../src/infrastructure/database/models/CategoryModel';
import { ProductModel } from '../../src/infrastructure/database/models/ProductModel';
import { UserModel } from '../../src/infrastructure/database/models/UserModel';
import { CouponModel } from '../../src/infrastructure/database/models/CouponModel';
import { UserRole } from '../../src/domain/enums/UserRole';

jest.mock('../../src/infrastructure/database/models/CategoryModel');
jest.mock('../../src/infrastructure/database/models/ProductModel');
jest.mock('../../src/infrastructure/database/models/UserModel');
jest.mock('../../src/infrastructure/database/models/CouponModel');

describe('Database Seeder (Unit Tests)', () => {
  describe('Seed Data Integrity', () => {
    it('should declare valid root categories', () => {
      expect(seedCategories.length).toBeGreaterThanOrEqual(4);
      for (const cat of seedCategories) {
        expect(cat.name).toBeDefined();
        expect(cat.slug).toMatch(/^[a-z0-9-]+$/);
        expect(cat.isActive).toBe(true);
      }
    });

    it('should declare admin and customer users with strong passwords', () => {
      expect(seedUsers.length).toBeGreaterThanOrEqual(2);
      const admin = seedUsers.find((u) => u.role === UserRole.ADMIN);
      const customer = seedUsers.find((u) => u.role === UserRole.CUSTOMER);

      expect(admin).toBeDefined();
      expect(customer).toBeDefined();
      expect(admin?.email).toBe('admin@shopnex.com');
      expect(customer?.email).toBe('customer@shopnex.com');
      expect(admin?.password.length).toBeGreaterThanOrEqual(12);
    });

    it('should declare products referencing declared category slugs', () => {
      expect(seedProducts.length).toBeGreaterThanOrEqual(8);
      const categorySlugs = new Set(seedCategories.map((c) => c.slug));

      for (const prod of seedProducts) {
        expect(categorySlugs.has(prod.categorySlug)).toBe(true);
        expect(prod.price).toBeGreaterThan(0);
        expect(prod.stock).toBeGreaterThanOrEqual(0);
        expect(prod.sku).toMatch(/^[A-Z0-9-]+$/);
      }
    });

    it('should declare valid coupons with future expiry dates', () => {
      expect(seedCoupons.length).toBeGreaterThanOrEqual(3);
      const now = new Date();

      for (const coupon of seedCoupons) {
        expect(coupon.code).toBe(coupon.code.toUpperCase());
        expect(coupon.discountAmount).toBeGreaterThan(0);
        expect(coupon.expiryDate.getTime()).toBeGreaterThan(now.getTime());
      }
    });
  });

  describe('runSeed Execution', () => {
    beforeEach(() => {
      jest.clearAllMocks();

      const fakeCatId = new mongoose.Types.ObjectId();
      (CategoryModel.deleteMany as jest.Mock).mockResolvedValue({});
      (CategoryModel.insertMany as jest.Mock).mockResolvedValue(
        seedCategories.map((c) => ({ ...c, _id: fakeCatId })),
      );
      (CategoryModel.findByIdAndUpdate as jest.Mock).mockResolvedValue({});

      (ProductModel.deleteMany as jest.Mock).mockResolvedValue({});
      (ProductModel.insertMany as jest.Mock).mockResolvedValue(seedProducts);
      (ProductModel.countDocuments as jest.Mock).mockResolvedValue(2);

      (UserModel.deleteMany as jest.Mock).mockResolvedValue({});
      (UserModel.create as jest.Mock).mockResolvedValue(seedUsers);

      (CouponModel.deleteMany as jest.Mock).mockResolvedValue({});
      (CouponModel.insertMany as jest.Mock).mockResolvedValue(seedCoupons);
    });

    it('should execute seeder and return correct counts for all models', async () => {
      const result = await runSeed();

      expect(CategoryModel.deleteMany).toHaveBeenCalled();
      expect(CategoryModel.insertMany).toHaveBeenCalledWith(seedCategories);
      expect(ProductModel.deleteMany).toHaveBeenCalled();
      expect(ProductModel.insertMany).toHaveBeenCalled();
      expect(UserModel.deleteMany).toHaveBeenCalled();
      expect(UserModel.create).toHaveBeenCalledWith(seedUsers);
      expect(CouponModel.deleteMany).toHaveBeenCalled();
      expect(CouponModel.insertMany).toHaveBeenCalledWith(seedCoupons);

      expect(result.categoriesCount).toBe(seedCategories.length);
      expect(result.productsCount).toBe(seedProducts.length);
      expect(result.usersCount).toBe(seedUsers.length);
      expect(result.couponsCount).toBe(seedCoupons.length);
    });
  });
});
