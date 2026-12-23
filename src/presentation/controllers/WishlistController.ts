import { Request, Response } from 'express';
import { inject, injectable } from 'tsyringe';
import { WishlistService } from '../../application/services/WishlistService';
import { sendSuccess } from '../../shared/utils/apiResponse';

@injectable()
export class WishlistController {
  constructor(
    @inject(WishlistService)
    private readonly wishlistService: WishlistService,
  ) {}

  getWishlist = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const wishlist = await this.wishlistService.getWishlist(userId);
    sendSuccess(res, wishlist, 'Wishlist retrieved successfully');
  };

  addToWishlist = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const productId = req.params.productId as string;

    const wishlist = await this.wishlistService.addToWishlist(userId, productId);
    sendSuccess(res, wishlist, 'Product added to wishlist');
  };

  removeFromWishlist = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const productId = req.params.productId as string;

    const wishlist = await this.wishlistService.removeFromWishlist(userId, productId);
    sendSuccess(res, wishlist, 'Product removed from wishlist');
  };

  moveToCart = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const productId = req.params.productId as string;

    const result = await this.wishlistService.moveToCart(userId, productId, req.body?.variantId);
    sendSuccess(res, result, 'Product moved to cart');
  };

  clearWishlist = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    await this.wishlistService.clearWishlist(userId);
    sendSuccess(res, { success: true }, 'Wishlist cleared successfully');
  };
}
