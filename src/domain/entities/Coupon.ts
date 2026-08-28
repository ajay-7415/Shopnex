export type DiscountType = 'percentage' | 'fixed';

export interface ICoupon {
  id: string;
  code: string;
  description?: string;
  discountType: DiscountType;
  discountAmount: number;
  minOrderAmount?: number;
  maxDiscountAmount?: number;
  startDate?: Date;
  expiryDate: Date;
  usageLimit?: number;
  usedCount: number;
  perUserLimit?: number;
  isActive: boolean;
  applicableCategories?: string[];
  applicableProducts?: string[];
  createdAt: Date;
  updatedAt: Date;
}
