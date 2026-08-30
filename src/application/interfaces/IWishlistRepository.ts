import { IWishlist } from '../../domain/entities/Wishlist';

export interface IWishlistRepository {
  findByUserId(userId: string): Promise<IWishlist | null>;
  findPopulatedByUserId(userId: string): Promise<any | null>;
  addItem(userId: string, productId: string): Promise<IWishlist>;
  removeItem(userId: string, productId: string): Promise<IWishlist>;
  clear(userId: string): Promise<boolean>;
}
