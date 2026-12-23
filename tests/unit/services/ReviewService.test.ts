import 'reflect-metadata';
import { ReviewService } from '../../../src/application/services/ReviewService';
import { IReviewRepository } from '../../../src/application/interfaces/IReviewRepository';
import { IProductRepository } from '../../../src/application/interfaces/IProductRepository';
import { ReviewStatus } from '../../../src/domain/enums/ReviewStatus';
import { ProductStatus } from '../../../src/domain/enums/ProductStatus';
import { IReview } from '../../../src/domain/entities/Review';
import { IProduct } from '../../../src/domain/entities/Product';
import { NotFoundError, AuthorizationError, AppError } from '../../../src/shared/errors';

describe('ReviewService (Unit Tests)', () => {
  let reviewService: ReviewService;
  const hasPurchased = jest.fn();
  let mockReviewRepo: jest.Mocked<IReviewRepository>;
  let mockProductRepo: jest.Mocked<IProductRepository>;
  let mockOrderRepo: { hasDeliveredProduct: jest.Mock };

  const userId = 'user-123';
  const otherUserId = 'user-456';
  const productId = 'prod-123';
  const reviewId = 'rev-123';

  const mockProduct: IProduct = {
    id: productId,
    name: 'Noise Cancelling Headphones',
    slug: 'noise-cancelling-headphones',
    sku: 'SKU-001',
    price: 199,
    stock: 50,
    lowStockThreshold: 5,
    status: ProductStatus.PUBLISHED,
    tags: ['audio', 'wireless'],
    images: ['https://example.com/headphones.jpg'],
    variants: [],
    averageRating: 4.5,
    reviewCount: 1,
    isFeatured: true,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockReview: IReview = {
    id: reviewId,
    productId,
    userId,
    userName: 'John Doe',
    rating: 5,
    title: 'Outstanding sound quality!',
    comment: 'These are the best headphones I have ever bought.',
    status: ReviewStatus.APPROVED,
    isVerifiedPurchase: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    mockReviewRepo = {
      create: jest.fn(),
      findById: jest.fn(),
      findByProductAndUser: jest.fn(),
      findByProductId: jest.fn(),
      findAll: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      calculateProductRatingStats: jest.fn(),
    };

    mockProductRepo = {
      create: jest.fn(),
      findById: jest.fn(),
      findBySlug: jest.fn(),
      findBySku: jest.fn(),
      findAll: jest.fn(),
      findLowStock: jest.fn(),
      findFeatured: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      updateStock: jest.fn(),
      existsBySlug: jest.fn(),
      existsBySku: jest.fn(),
    };

    mockOrderRepo = { hasDeliveredProduct: jest.fn().mockResolvedValue(true) };
    reviewService = new ReviewService(mockReviewRepo, mockProductRepo, mockOrderRepo);
  });

  describe('createReview', () => {
    it('should successfully create a review and sync product rating', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockReviewRepo.findByProductAndUser.mockResolvedValue(null);
      mockReviewRepo.create.mockResolvedValue(mockReview);
      mockReviewRepo.calculateProductRatingStats.mockResolvedValue({
        averageRating: 5.0,
        reviewCount: 2,
      });

      const result = await reviewService.createReview(productId, userId, 'John Doe', {
        rating: 5,
        title: 'Outstanding sound quality!',
        comment: 'These are the best headphones I have ever bought.',
      });

      expect(result.id).toBe(reviewId);
      expect(mockReviewRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          productId,
          userId,
          rating: 5,
          status: ReviewStatus.APPROVED,
        }),
      );
      expect(mockProductRepo.update).toHaveBeenCalledWith(productId, {
        averageRating: 5.0,
        reviewCount: 2,
      });
    });

    it('holds reviews from customers without a delivered order for moderation', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockReviewRepo.findByProductAndUser.mockResolvedValue(null);
      mockReviewRepo.create.mockResolvedValue({
        ...mockReview,
        status: ReviewStatus.PENDING,
        isVerifiedPurchase: false,
      });
      mockOrderRepo.hasDeliveredProduct.mockResolvedValue(false);

      await reviewService.createReview(productId, userId, 'John Doe', {
        rating: 1,
        title: 'Never bought it',
        comment: 'Posting without a purchase.',
      });

      expect(mockOrderRepo.hasDeliveredProduct).toHaveBeenCalledWith(userId, productId);
      expect(mockReviewRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ status: ReviewStatus.PENDING, isVerifiedPurchase: false }),
      );
      expect(mockReviewRepo.calculateProductRatingStats).not.toHaveBeenCalled();
      expect(mockProductRepo.update).not.toHaveBeenCalled();
    });

    it('marks reviews from delivered orders as verified', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockReviewRepo.findByProductAndUser.mockResolvedValue(null);
      mockReviewRepo.create.mockResolvedValue(mockReview);
      mockReviewRepo.calculateProductRatingStats.mockResolvedValue({
        averageRating: 4,
        reviewCount: 1,
      });

      await reviewService.createReview(productId, userId, 'John Doe', {
        rating: 4,
        title: 'Good buy',
        comment: 'Arrived on time and works well.',
      });

      expect(mockReviewRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ status: ReviewStatus.APPROVED, isVerifiedPurchase: true }),
      );
    });

    it('should throw NotFoundError if product does not exist', async () => {
      mockProductRepo.findById.mockResolvedValue(null);

      await expect(
        reviewService.createReview('non-existent', userId, 'John', {
          rating: 5,
          title: 'Great',
          comment: 'Very good product',
        }),
      ).rejects.toThrow(NotFoundError);
    });

    it('should throw AppError if user already reviewed the product', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockReviewRepo.findByProductAndUser.mockResolvedValue(mockReview);

      await expect(
        reviewService.createReview(productId, userId, 'John', {
          rating: 5,
          title: 'Great',
          comment: 'Very good product',
        }),
      ).rejects.toThrow(AppError);
    });
  });

  describe('getProductReviews', () => {
    it('should return paginated approved reviews for a product', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockReviewRepo.findByProductId.mockResolvedValue({
        reviews: [mockReview],
        total: 1,
      });

      const result = await reviewService.getProductReviews(productId, 1, 10);

      expect(result.reviews).toHaveLength(1);
      expect(result.total).toBe(1);
    });

    it('should throw NotFoundError if product not found', async () => {
      mockProductRepo.findById.mockResolvedValue(null);

      await expect(reviewService.getProductReviews('unknown-product', 1, 10)).rejects.toThrow(
        NotFoundError,
      );
    });
  });

  describe('getAllReviewsAdmin', () => {
    it('should return all reviews for admin', async () => {
      mockReviewRepo.findAll.mockResolvedValue({
        reviews: [mockReview],
        total: 1,
      });

      const result = await reviewService.getAllReviewsAdmin({});
      expect(result.reviews).toHaveLength(1);
    });
  });

  describe('moderateReview', () => {
    it('should update review status and sync product rating', async () => {
      mockReviewRepo.findById.mockResolvedValue(mockReview);
      mockReviewRepo.update.mockResolvedValue({
        ...mockReview,
        status: ReviewStatus.REJECTED,
      });
      mockReviewRepo.calculateProductRatingStats.mockResolvedValue({
        averageRating: 0,
        reviewCount: 0,
      });

      const result = await reviewService.moderateReview(reviewId, {
        status: ReviewStatus.REJECTED,
      });

      expect(result.status).toBe(ReviewStatus.REJECTED);
      expect(mockReviewRepo.update).toHaveBeenCalledWith(reviewId, {
        status: ReviewStatus.REJECTED,
      });
      expect(mockProductRepo.update).toHaveBeenCalled();
    });

    it('should throw NotFoundError if review not found', async () => {
      mockReviewRepo.findById.mockResolvedValue(null);

      await expect(
        reviewService.moderateReview('unknown', { status: ReviewStatus.REJECTED }),
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('deleteReview', () => {
    it('should allow review owner to delete their review', async () => {
      mockReviewRepo.findById.mockResolvedValue(mockReview);
      mockReviewRepo.delete.mockResolvedValue(true);
      mockReviewRepo.calculateProductRatingStats.mockResolvedValue({
        averageRating: 0,
        reviewCount: 0,
      });

      const result = await reviewService.deleteReview(reviewId, userId, 'customer');

      expect(result).toBe(true);
      expect(mockReviewRepo.delete).toHaveBeenCalledWith(reviewId);
      expect(mockProductRepo.update).toHaveBeenCalled();
    });

    it('should allow admin to delete any review', async () => {
      mockReviewRepo.findById.mockResolvedValue(mockReview);
      mockReviewRepo.delete.mockResolvedValue(true);
      mockReviewRepo.calculateProductRatingStats.mockResolvedValue({
        averageRating: 0,
        reviewCount: 0,
      });

      const result = await reviewService.deleteReview(reviewId, 'admin-id', 'admin');

      expect(result).toBe(true);
    });

    it('should throw AuthorizationError if non-owner tries to delete', async () => {
      mockReviewRepo.findById.mockResolvedValue(mockReview);

      await expect(reviewService.deleteReview(reviewId, otherUserId, 'customer')).rejects.toThrow(
        AuthorizationError,
      );
    });

    it('should throw NotFoundError if review does not exist', async () => {
      mockReviewRepo.findById.mockResolvedValue(null);

      await expect(reviewService.deleteReview('invalid-id', userId, 'customer')).rejects.toThrow(
        NotFoundError,
      );
    });
  });
});
