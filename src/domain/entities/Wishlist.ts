export interface IWishlistItem {
  productId: string;
  addedAt: Date;
}

export interface IWishlist {
  id: string;
  userId: string;
  items: IWishlistItem[];
  createdAt: Date;
  updatedAt: Date;
}
