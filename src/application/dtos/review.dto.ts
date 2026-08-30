import { ReviewStatus } from '../../domain/enums/ReviewStatus';

export interface CreateReviewDto {
  rating: number;
  title: string;
  comment: string;
}

export interface UpdateReviewDto {
  rating?: number;
  title?: string;
  comment?: string;
}

export interface ModerateReviewDto {
  status: ReviewStatus;
}

export interface ReviewQueryDto {
  page?: number;
  limit?: number;
  status?: ReviewStatus;
  productId?: string;
  userId?: string;
}

export interface ReviewResponseDto {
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
