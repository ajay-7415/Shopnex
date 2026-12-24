import { literalSearch } from '../../../shared/utils/literalSearch';
import mongoose from 'mongoose';
import { injectable } from 'tsyringe';
import { ICouponRepository } from '../../../application/interfaces/ICouponRepository';
import { ICoupon } from '../../../domain/entities/Coupon';
import { CouponModel, ICouponDocument } from '../models/CouponModel';

@injectable()
export class CouponRepository implements ICouponRepository {
  private toEntity(doc: ICouponDocument): ICoupon {
    const json = doc.toJSON() as unknown as ICoupon;
    json.id = doc._id.toString();
    if (doc.applicableCategories) {
      json.applicableCategories = doc.applicableCategories.map((c: any) =>
        c._id ? c._id.toString() : c.toString(),
      );
    }
    if (doc.applicableProducts) {
      json.applicableProducts = doc.applicableProducts.map((p: any) =>
        p._id ? p._id.toString() : p.toString(),
      );
    }
    return json;
  }

  async create(data: Partial<ICoupon>): Promise<ICoupon> {
    const coupon = new CouponModel({
      code: data.code?.toUpperCase(),
      description: data.description,
      discountType: data.discountType,
      discountAmount: data.discountAmount,
      minOrderAmount: data.minOrderAmount ?? 0,
      maxDiscountAmount: data.maxDiscountAmount,
      startDate: data.startDate ?? new Date(),
      expiryDate: data.expiryDate,
      usageLimit: data.usageLimit,
      usedCount: data.usedCount ?? 0,
      perUserLimit: data.perUserLimit ?? 1,
      isActive: data.isActive ?? true,
      applicableCategories: data.applicableCategories?.map((id) => new mongoose.Types.ObjectId(id)),
      applicableProducts: data.applicableProducts?.map((id) => new mongoose.Types.ObjectId(id)),
    });

    const saved = await coupon.save();
    return this.toEntity(saved);
  }

  async findById(id: string): Promise<ICoupon | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }
    const doc = await CouponModel.findById(id);
    return doc ? this.toEntity(doc) : null;
  }

  async findByCode(code: string): Promise<ICoupon | null> {
    const doc = await CouponModel.findOne({ code: code.toUpperCase().trim() });
    return doc ? this.toEntity(doc) : null;
  }

  async findAll(
    filter: Record<string, any> = {},
    options: { skip?: number; limit?: number; sort?: any } = {},
  ): Promise<{ coupons: ICoupon[]; total: number }> {
    const mongoFilter: Record<string, any> = {};

    if (filter.isActive !== undefined) {
      mongoFilter.isActive = filter.isActive;
    }
    if (filter.search) {
      const regex = literalSearch(filter.search);
      mongoFilter.$or = [{ code: regex }, { description: regex }];
    }
    if (filter.discountType) {
      mongoFilter.discountType = filter.discountType;
    }

    const limit = options.limit || 20;
    const skip = options.skip || 0;
    const sort = options.sort || { createdAt: -1 };

    const [total, docs] = await Promise.all([
      CouponModel.countDocuments(mongoFilter),
      CouponModel.find(mongoFilter).sort(sort).skip(skip).limit(limit),
    ]);

    return {
      coupons: docs.map((d) => this.toEntity(d)),
      total,
    };
  }

  async update(id: string, data: Partial<ICoupon>): Promise<ICoupon | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }

    const updateDoc: Record<string, any> = {};
    if (data.code !== undefined) updateDoc.code = data.code.toUpperCase();
    if (data.description !== undefined) updateDoc.description = data.description;
    if (data.discountType !== undefined) updateDoc.discountType = data.discountType;
    if (data.discountAmount !== undefined) updateDoc.discountAmount = data.discountAmount;
    if (data.minOrderAmount !== undefined) updateDoc.minOrderAmount = data.minOrderAmount;
    if (data.maxDiscountAmount !== undefined) updateDoc.maxDiscountAmount = data.maxDiscountAmount;
    if (data.startDate !== undefined) updateDoc.startDate = data.startDate;
    if (data.expiryDate !== undefined) updateDoc.expiryDate = data.expiryDate;
    if (data.usageLimit !== undefined) updateDoc.usageLimit = data.usageLimit;
    if (data.perUserLimit !== undefined) updateDoc.perUserLimit = data.perUserLimit;
    if (data.isActive !== undefined) updateDoc.isActive = data.isActive;
    if (data.applicableCategories !== undefined) {
      updateDoc.applicableCategories = data.applicableCategories.map(
        (c) => new mongoose.Types.ObjectId(c),
      );
    }
    if (data.applicableProducts !== undefined) {
      updateDoc.applicableProducts = data.applicableProducts.map(
        (p) => new mongoose.Types.ObjectId(p),
      );
    }

    const updated = await CouponModel.findByIdAndUpdate(
      id,
      { $set: updateDoc },
      { returnDocument: 'after' },
    );
    return updated ? this.toEntity(updated) : null;
  }

  async delete(id: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return false;
    }
    const res = await CouponModel.findByIdAndDelete(id);
    return !!res;
  }

  async decrementUsedCount(code: string): Promise<void> {
    await CouponModel.updateOne(
      { code: code.toUpperCase().trim(), usedCount: { $gt: 0 } },
      { $inc: { usedCount: -1 } },
    );
  }

  async incrementUsedCount(id: string): Promise<ICoupon | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }
    const updated = await CouponModel.findByIdAndUpdate(
      id,
      { $inc: { usedCount: 1 } },
      { returnDocument: 'after' },
    );
    return updated ? this.toEntity(updated) : null;
  }
}
