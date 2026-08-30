export interface WishlistItemResponseDto {
  productId: string;
  product?: {
    id: string;
    name: string;
    slug: string;
    price: number;
    images: string[];
    stock: number;
    status: string;
  };
  addedAt: Date;
}

export interface WishlistResponseDto {
  id: string;
  userId: string;
  itemCount: number;
  items: WishlistItemResponseDto[];
  createdAt: Date;
  updatedAt: Date;
}
