import { IReview } from '../../domain/entities/Review';
import { ReviewQueryDto } from '../dtos/review.dto';

export interface IReviewRepository {
  create(data: Partial<IReview>): Promise<IReview>;
  findById(id: string): Promise<IReview | null>;
  findByProductAndUser(productId: string, userId: string): Promise<IReview | null>;
  findByProductId(
    productId: string,
    page: number,
    limit: number,
  ): Promise<{ reviews: IReview[]; total: number }>;
  findAll(
    query: ReviewQueryDto,
  ): Promise<{ reviews: IReview[]; total: number }>;
  update(id: string, data: Partial<IReview>): Promise<IReview | null>;
  delete(id: string): Promise<boolean>;
  calculateProductRatingStats(
    productId: string,
  ): Promise<{ averageRating: number; reviewCount: number }>;
}
