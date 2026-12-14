import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase, env } from '../../../config';
import { CategoryModel } from '../models/CategoryModel';
import { ProductModel } from '../models/ProductModel';
import { UserModel } from '../models/UserModel';
import { CouponModel } from '../models/CouponModel';
import { seedCategories, seedProducts, seedUsers, seedCoupons } from './seedData';

export interface SeedResult {
  categoriesCount: number;
  productsCount: number;
  usersCount: number;
  couponsCount: number;
}

/**
 * Programmatic database seeder with sample data.
 */
export async function runSeed(): Promise<SeedResult> {
  if (env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test') {
    throw new Error('Demo seeding is available only in development and test environments');
  }

  const createdCategories = [];
  for (const category of seedCategories) {
    createdCategories.push(
      (await CategoryModel.findOne({ slug: category.slug })) ??
        (await CategoryModel.create(category)),
    );
  }
  const categoryMap = new Map<string, mongoose.Types.ObjectId>();
  for (const cat of createdCategories) {
    categoryMap.set(cat.slug, cat._id as mongoose.Types.ObjectId);
  }

  // 2. Seed Products with Category References
  const productDocs = seedProducts.map((prod) => {
    const { categorySlug, ...rest } = prod;
    const categoryId = categoryMap.get(categorySlug) || null;
    return {
      ...rest,
      categoryId,
    };
  });
  const createdProducts = [];
  for (const product of productDocs) {
    createdProducts.push(
      (await ProductModel.findOne({ slug: product.slug })) ?? (await ProductModel.create(product)),
    );
  }

  // Update category product counts
  for (const cat of createdCategories) {
    const count = await ProductModel.countDocuments({ categoryId: cat._id });
    await CategoryModel.findByIdAndUpdate(cat._id, { productCount: count });
  }

  // 3. Seed Users (using create to trigger pre-save password hashing hooks)
  const createdUsers = [];
  for (const user of seedUsers) {
    createdUsers.push(
      (await UserModel.findOne({ email: user.email })) ?? (await UserModel.create(user)),
    );
  }

  // 4. Seed Coupons
  const createdCoupons = [];
  for (const coupon of seedCoupons) {
    createdCoupons.push(
      (await CouponModel.findOne({ code: coupon.code })) ?? (await CouponModel.create(coupon)),
    );
  }

  return {
    categoriesCount: createdCategories.length,
    productsCount: createdProducts.length,
    usersCount: createdUsers.length,
    couponsCount: createdCoupons.length,
  };
}

async function main() {
  try {
    if (mongoose.connection.readyState === 0) {
      await connectDatabase();
    }
    const result = await runSeed();
    console.log('✅ Database seeded successfully:');
    console.log(`   - Categories: ${result.categoriesCount}`);
    console.log(`   - Products:   ${result.productsCount}`);
    console.log(`   - Users:      ${result.usersCount}`);
    console.log(`   - Coupons:    ${result.couponsCount}`);
  } catch (error) {
    console.error('❌ Seeder execution failed:', error);
    process.exit(1);
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await disconnectDatabase();
    }
  }
}

if (require.main === module) {
  void main();
}
