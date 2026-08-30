import { Router } from 'express';
import { container } from 'tsyringe';
import { ReviewController } from '../../controllers/ReviewController';
import { validate } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { UserRole } from '../../../domain/enums/UserRole';
import {
  createReviewSchema,
  moderateReviewSchema,
  reviewIdParamSchema,
  productIdParamSchema,
  reviewQuerySchema,
} from '../../validators/review.validator';
import { asyncHandler } from '../../../shared/utils';

const reviewRouter = Router();
const getController = () => container.resolve(ReviewController);

// Public: Get reviews for a product
reviewRouter.get(
  '/products/:productId',
  validate(productIdParamSchema),
  asyncHandler((req, res) => getController().getProductReviews(req, res)),
);

// Customer: Submit review for a product
reviewRouter.post(
  '/products/:productId',
  authenticate,
  validate(createReviewSchema),
  asyncHandler((req, res) => getController().createReview(req, res)),
);

// Admin: Get all reviews for moderation
reviewRouter.get(
  '/admin',
  authenticate,
  authorize(UserRole.ADMIN),
  validate(reviewQuerySchema),
  asyncHandler((req, res) => getController().getAllReviewsAdmin(req, res)),
);

// Admin: Moderate review (approve/reject)
reviewRouter.patch(
  '/:id/status',
  authenticate,
  authorize(UserRole.ADMIN),
  validate(moderateReviewSchema),
  asyncHandler((req, res) => getController().moderateReview(req, res)),
);

// Customer / Admin: Delete review
reviewRouter.delete(
  '/:id',
  authenticate,
  validate(reviewIdParamSchema),
  asyncHandler((req, res) => getController().deleteReview(req, res)),
);

export { reviewRouter };
