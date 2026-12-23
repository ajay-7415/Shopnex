export type DiscountType = 'percentage' | 'fixed';

export interface ICoupon {
  id: string;
  code: string;
  description?: string;
  discountType: DiscountType;
  discountAmount: number;
  minOrderAmount?: number;
  // null means unlimited
  maxDiscountAmount?: number | null;
  startDate?: Date;
  expiryDate: Date;
  usageLimit?: number | null;
  usedCount: number;
  perUserLimit?: number | null;
  isActive: boolean;
  applicableCategories?: string[];
  applicableProducts?: string[];
  createdAt: Date;
  updatedAt: Date;
}
