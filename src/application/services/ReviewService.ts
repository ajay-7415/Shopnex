import { injectable, inject } from 'tsyringe';
import { IReviewRepository } from '../interfaces/IReviewRepository';
import { IProductRepository } from '../interfaces/IProductRepository';
import { IOrderRepository } from '../interfaces/IOrderRepository';
import {
  CreateReviewDto,
  ModerateReviewDto,
  ReviewQueryDto,
  ReviewResponseDto,
} from '../dtos/review.dto';
import { isAdminRole } from '../../domain/enums/UserRole';
import { ReviewStatus } from '../../domain/enums/ReviewStatus';
import { NotFoundError, AuthorizationError, AppError } from '../../shared/errors';
import { parsePagination } from '../../shared/utils/pagination';
import { logger } from '../../shared/logger/Logger';

@injectable()
export class ReviewService {
  constructor(
    @inject('IReviewRepository') private readonly reviewRepository: IReviewRepository,
    @inject('IProductRepository') private readonly productRepository: IProductRepository,
    @inject('IOrderRepository')
    private readonly orderRepository: Pick<IOrderRepository, 'hasDeliveredProduct'>,
  ) {}

  private async syncProductRating(productId: string): Promise<void> {
    try {
      const stats = await this.reviewRepository.calculateProductRatingStats(productId);
      await this.productRepository.update(productId, {
        averageRating: stats.averageRating,
        reviewCount: stats.reviewCount,
      });
    } catch (err: any) {
      logger.error(`Failed to sync product rating for ${productId}: ${err.message}`);
    }
  }

  async createReview(
    productId: string,
    userId: string,
    userName: string,
    dto: CreateReviewDto,
  ): Promise<ReviewResponseDto> {
    const product = await this.productRepository.findById(productId);
    if (!product) {
      throw new NotFoundError('Product');
    }

    const existingReview = await this.reviewRepository.findByProductAndUser(productId, userId);
    if (existingReview) {
      throw new AppError('You have already reviewed this product', 409, 'DUPLICATE_REVIEW');
    }

    // Reviews from customers who received the product publish straight away
    // and carry the verified badge. Anyone else waits for an admin.
    const isVerifiedPurchase = await this.orderRepository.hasDeliveredProduct(userId, productId);

    const review = await this.reviewRepository.create({
      productId,
      userId,
      userName: userName || 'Customer',
      rating: dto.rating,
      title: dto.title,
      comment: dto.comment,
      status: isVerifiedPurchase ? ReviewStatus.APPROVED : ReviewStatus.PENDING,
      isVerifiedPurchase,
    });

    if (isVerifiedPurchase) {
      await this.syncProductRating(productId);
    }
    logger.info(
      { productId, userId, verified: isVerifiedPurchase },
      'Review created; unverified reviews wait for moderation',
    );

    return review as ReviewResponseDto;
  }

  async getProductReviews(
    productId: string,
    requestedPage: number = 1,
    requestedLimit: number = 10,
  ): Promise<{ reviews: ReviewResponseDto[]; total: number }> {
    const { page, limit } = parsePagination({ page: requestedPage, limit: requestedLimit });
    const product = await this.productRepository.findById(productId);
    if (!product) {
      throw new NotFoundError('Product');
    }

    const result = await this.reviewRepository.findByProductId(productId, page, limit);
    return {
      reviews: result.reviews as ReviewResponseDto[],
      total: result.total,
    };
  }

  async getAllReviewsAdmin(
    query: ReviewQueryDto,
  ): Promise<{ reviews: ReviewResponseDto[]; total: number }> {
    const { page, limit } = parsePagination({ page: query.page, limit: query.limit });
    const result = await this.reviewRepository.findAll({
      ...query,
      page,
      limit,
    });
    return {
      reviews: result.reviews as ReviewResponseDto[],
      total: result.total,
    };
  }

  async moderateReview(reviewId: string, dto: ModerateReviewDto): Promise<ReviewResponseDto> {
    const review = await this.reviewRepository.findById(reviewId);
    if (!review) {
      throw new NotFoundError('Review');
    }

    const updated = await this.reviewRepository.update(reviewId, {
      status: dto.status,
    });

    await this.syncProductRating(review.productId);
    logger.info(`Review ${reviewId} moderated to status ${dto.status}`);

    return updated as ReviewResponseDto;
  }

  async deleteReview(reviewId: string, userId: string, role: string): Promise<boolean> {
    const review = await this.reviewRepository.findById(reviewId);
    if (!review) {
      throw new NotFoundError('Review');
    }

    if (!isAdminRole(role) && review.userId !== userId) {
      throw new AuthorizationError('You are not authorized to delete this review');
    }

    const deleted = await this.reviewRepository.delete(reviewId);
    if (deleted) {
      await this.syncProductRating(review.productId);
      logger.info(`Review ${reviewId} deleted by user ${userId}`);
    }

    return deleted;
  }
}
