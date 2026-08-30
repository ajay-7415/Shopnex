import { Request, Response } from 'express';
import { injectable, inject } from 'tsyringe';
import { ReviewService } from '../../application/services/ReviewService';
import { sendSuccess, sendCreated } from '../../shared/utils/apiResponse';

@injectable()
export class ReviewController {
  constructor(
    @inject(ReviewService) private readonly reviewService: ReviewService,
  ) {}

  createReview = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const userName = (req.user as any)?.firstName || (req.user as any)?.name || 'Customer';
    const productId = req.params.productId as string;

    const result = await this.reviewService.createReview(
      productId,
      userId,
      userName,
      req.body,
    );
    sendCreated(res, result, 'Review submitted successfully');
  };

  getProductReviews = async (req: Request, res: Response): Promise<void> => {
    const productId = req.params.productId as string;
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 10;

    const result = await this.reviewService.getProductReviews(productId, page, limit);
    sendSuccess(res, result, 'Product reviews retrieved successfully');
  };

  getAllReviewsAdmin = async (req: Request, res: Response): Promise<void> => {
    const result = await this.reviewService.getAllReviewsAdmin(req.query as any);
    sendSuccess(res, result, 'All reviews retrieved successfully');
  };

  moderateReview = async (req: Request, res: Response): Promise<void> => {
    const reviewId = req.params.id as string;
    const result = await this.reviewService.moderateReview(reviewId, req.body);
    sendSuccess(res, result, 'Review status updated successfully');
  };

  deleteReview = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const role = req.user!.role;
    const reviewId = req.params.id as string;

    await this.reviewService.deleteReview(reviewId, userId, role);
    sendSuccess(res, { success: true }, 'Review deleted successfully');
  };
}
