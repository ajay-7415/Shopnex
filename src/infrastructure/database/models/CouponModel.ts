import mongoose, { Document, Schema } from 'mongoose';
import { DiscountType } from '../../../domain/entities/Coupon';

export interface ICouponDocument extends Document {
  code: string;
  description?: string;
  discountType: DiscountType;
  discountAmount: number;
  minOrderAmount?: number;
  maxDiscountAmount?: number | null;
  startDate?: Date;
  expiryDate: Date;
  usageLimit?: number | null;
  usedCount: number;
  perUserLimit?: number | null;
  isActive: boolean;
  applicableCategories?: mongoose.Types.ObjectId[];
  applicableProducts?: mongoose.Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const CouponSchema = new Schema<ICouponDocument>(
  {
    code: {
      type: String,
      required: [true, 'Coupon code is required'],
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
    },
    discountType: {
      type: String,
      enum: ['percentage', 'fixed'],
      required: [true, 'Discount type is required'],
    },
    discountAmount: {
      type: Number,
      required: [true, 'Discount amount is required'],
      min: [0, 'Discount amount cannot be negative'],
    },
    minOrderAmount: {
      type: Number,
      min: [0, 'Minimum order amount cannot be negative'],
      default: 0,
    },
    maxDiscountAmount: {
      type: Number,
      min: [0, 'Maximum discount amount cannot be negative'],
    },
    startDate: {
      type: Date,
      default: Date.now,
    },
    expiryDate: {
      type: Date,
      required: [true, 'Expiry date is required'],
      index: true,
    },
    usageLimit: {
      type: Number,
      min: [1, 'Usage limit must be at least 1'],
    },
    usedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    perUserLimit: {
      type: Number,
      min: [1, 'Per user limit must be at least 1'],
      default: 1,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    applicableCategories: [
      {
        type: Schema.Types.ObjectId,
        ref: 'Category',
      },
    ],
    applicableProducts: [
      {
        type: Schema.Types.ObjectId,
        ref: 'Product',
      },
    ],
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, any>) => {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        if (ret.applicableCategories && Array.isArray(ret.applicableCategories)) {
          ret.applicableCategories = ret.applicableCategories.map((c: any) =>
            c._id ? c._id.toString() : c.toString(),
          );
        }
        if (ret.applicableProducts && Array.isArray(ret.applicableProducts)) {
          ret.applicableProducts = ret.applicableProducts.map((p: any) =>
            p._id ? p._id.toString() : p.toString(),
          );
        }
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

CouponSchema.index({ code: 1, isActive: 1 });
CouponSchema.index({ expiryDate: 1, isActive: 1 });

export const CouponModel = mongoose.model<ICouponDocument>('Coupon', CouponSchema);
