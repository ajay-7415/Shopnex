import { Router } from 'express';
import { container } from 'tsyringe';
import { WishlistController } from '../../controllers/WishlistController';
import { authenticate } from '../../middleware/auth.middleware';
import { validate } from '../../middleware/validate.middleware';
import { moveToCartSchema, productIdParamSchema } from '../../validators/wishlist.validator';
import { asyncHandler } from '../../../shared/utils';

const wishlistRouter = Router();
const getController = () => container.resolve(WishlistController);

// All wishlist routes require customer authentication
wishlistRouter.use(authenticate);

wishlistRouter.get(
  '/',
  asyncHandler((req, res) => getController().getWishlist(req, res)),
);

wishlistRouter.post(
  '/products/:productId',
  validate(productIdParamSchema),
  asyncHandler((req, res) => getController().addToWishlist(req, res)),
);

wishlistRouter.delete(
  '/products/:productId',
  validate(productIdParamSchema),
  asyncHandler((req, res) => getController().removeFromWishlist(req, res)),
);

wishlistRouter.post(
  '/products/:productId/move-to-cart',
  validate(moveToCartSchema),
  asyncHandler((req, res) => getController().moveToCart(req, res)),
);

wishlistRouter.delete(
  '/',
  asyncHandler((req, res) => getController().clearWishlist(req, res)),
);

export { wishlistRouter };
