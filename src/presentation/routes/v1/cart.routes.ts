import { Router } from 'express';
import { container } from 'tsyringe';
import { CartController } from '../../controllers/CartController';
import { validate } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import {
  addToCartSchema,
  updateCartItemQuantitySchema,
  removeCartItemSchema,
} from '../../validators/cart.validator';
import { asyncHandler } from '../../../shared/utils';

const cartRouter = Router();
const getController = () => container.resolve(CartController);

// All cart routes require authentication
cartRouter.use(authenticate);

cartRouter.get(
  '/',
  asyncHandler((req, res) => getController().getCart(req, res)),
);

cartRouter.post(
  '/items',
  validate(addToCartSchema),
  asyncHandler((req, res) => getController().addItem(req, res)),
);

cartRouter.patch(
  '/items/:productId',
  validate(updateCartItemQuantitySchema),
  asyncHandler((req, res) => getController().updateQuantity(req, res)),
);

cartRouter.delete(
  '/items/:productId',
  validate(removeCartItemSchema),
  asyncHandler((req, res) => getController().removeItem(req, res)),
);

cartRouter.delete(
  '/',
  asyncHandler((req, res) => getController().clearCart(req, res)),
);

export { cartRouter };
