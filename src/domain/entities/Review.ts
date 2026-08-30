import { ReviewStatus } from '../enums/ReviewStatus';

export interface IReview {
  id: string;
  productId: string;
  userId: string;
  userName?: string;
  rating: number;
  title: string;
  comment: string;
  status: ReviewStatus;
  isVerifiedPurchase?: boolean;
  createdAt: Date;
  updatedAt: Date;
}
