import { Request, Response } from 'express';
import { injectable, inject } from 'tsyringe';
import { CartService } from '../../application/services/CartService';
import { sendSuccess } from '../../shared/utils/apiResponse';

@injectable()
export class CartController {
  constructor(@inject(CartService) private readonly cartService: CartService) {}

  getCart = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const cart = await this.cartService.getCart(userId);
    sendSuccess(res, cart, 'Cart retrieved successfully');
  };

  addItem = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const cart = await this.cartService.addItem(userId, req.body);
    sendSuccess(res, cart, 'Item added to cart successfully');
  };

  updateQuantity = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const productId = req.params.productId as string;
    const cart = await this.cartService.updateItemQuantity(userId, productId, req.body);
    sendSuccess(res, cart, 'Cart item quantity updated successfully');
  };

  removeItem = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const productId = req.params.productId as string;
    const variantId = req.query.variantId as string | undefined;
    const cart = await this.cartService.removeItem(userId, productId, variantId);
    sendSuccess(res, cart, 'Item removed from cart successfully');
  };

  clearCart = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const cart = await this.cartService.clearCart(userId);
    sendSuccess(res, cart, 'Cart cleared successfully');
  };
}
