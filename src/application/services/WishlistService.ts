import { inject, injectable } from 'tsyringe';
import { IWishlistRepository } from '../interfaces/IWishlistRepository';
import { IProductRepository } from '../interfaces/IProductRepository';
import { CartService } from './CartService';
import { WishlistResponseDto } from '../dtos/wishlist.dto';
import { STOREFRONT_PRODUCT_STATUSES } from '../../domain/enums/ProductStatus';
import { NotFoundError } from '../../shared/errors';
import { logger } from '../../shared/logger/Logger';

@injectable()
export class WishlistService {
  constructor(
    @inject('IWishlistRepository')
    private readonly wishlistRepository: IWishlistRepository,
    @inject('IProductRepository')
    private readonly productRepository: IProductRepository,
    @inject(CartService)
    private readonly cartService: CartService,
  ) {}

  async getWishlist(userId: string): Promise<WishlistResponseDto> {
    const data = await this.wishlistRepository.findPopulatedByUserId(userId);
    if (!data) {
      return {
        id: '',
        userId,
        itemCount: 0,
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    }

    const items = (data.items || []).map((item: any) => {
      const p = item.product;
      return {
        productId: item.productId || p?.id || p?._id?.toString() || '',
        product: p
          ? {
              id: p.id || p._id?.toString(),
              name: p.name,
              slug: p.slug,
              price: p.price,
              images: p.images || [],
              stock: p.stock ?? 0,
              status: p.status,
            }
          : undefined,
        addedAt: item.addedAt,
      };
    });

    return {
      id: data.id,
      userId: data.userId,
      itemCount: items.length,
      items,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    };
  }

  async addToWishlist(userId: string, productId: string): Promise<WishlistResponseDto> {
    const product = await this.productRepository.findById(productId);
    // The wishlist shows the name, price and stock, which must stay private before a launch.
    if (!product?.isActive || !STOREFRONT_PRODUCT_STATUSES.includes(product.status)) {
      throw new NotFoundError('Product');
    }

    await this.wishlistRepository.addItem(userId, productId);
    logger.info(`Product ${productId} added to wishlist for user ${userId}`);

    return this.getWishlist(userId);
  }

  async removeFromWishlist(userId: string, productId: string): Promise<WishlistResponseDto> {
    await this.wishlistRepository.removeItem(userId, productId);
    logger.info(`Product ${productId} removed from wishlist for user ${userId}`);

    return this.getWishlist(userId);
  }

  async moveToCart(
    userId: string,
    productId: string,
    variantId?: string,
  ): Promise<{ wishlist: WishlistResponseDto; cart: any }> {
    const product = await this.productRepository.findById(productId);
    if (!product) {
      throw new NotFoundError('Product');
    }

    const cart = await this.cartService.addItem(userId, {
      productId,
      ...(variantId ? { variantId } : {}),
      quantity: 1,
    });

    const wishlist = await this.removeFromWishlist(userId, productId);
    logger.info(`Product ${productId} moved from wishlist to cart for user ${userId}`);

    return { wishlist, cart };
  }

  async clearWishlist(userId: string): Promise<boolean> {
    const result = await this.wishlistRepository.clear(userId);
    logger.info(`Wishlist cleared for user ${userId}`);
    return result;
  }
}
